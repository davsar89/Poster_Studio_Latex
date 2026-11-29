import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { FileText, Loader2, Maximize, Minus, Plus, RefreshCw } from 'lucide-react';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';
import { urls, type CompileMode } from '../api';
import { PX_PER_CM } from '../lib/poster';
import { compileNow } from '../lib/session';
import { useBuildFingerprint } from '../lib/hash';
import { Button, Tip, cx } from './ui/primitives';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const PAD = 48;

/** The compiled PDF (the final authority), rendered with pdf.js at the same zoom as the preview. */
export function PdfView() {
  const slug = useDoc((s) => s.slug)!;
  const revision = useBuildFingerprint();
  const poster = useDoc((s) => s.poster)!;
  const draft = useUI((s) => s.compile.draft);
  const final = useUI((s) => s.compile.final);
  const view = useUI((s) => s.view);
  const zoom = useUI((s) => s.zoom);
  const fit = useUI((s) => s.fit);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  // Height / width of the PDF's own page: a PDF built before a size change must not be stretched to the new size.
  const [aspect, setAspect] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  // Pick whichever built PDF is current (prefer final if both match), else the most recently updated existing one.
  const draftOk = !!draft?.pdfUpdated;
  const finalOk = !!final?.pdfUpdated;
  const mode: CompileMode =
    finalOk && final?.pdfRevision === revision
      ? 'final'
      : draftOk && draft?.pdfRevision === revision
        ? 'draft'
        : finalOk && (!draftOk || (final!.pdfUpdated ?? 0) > (draft!.pdfUpdated ?? 0))
          ? 'final'
          : 'draft';
  const active = mode === 'final' ? final : draft;
  const version = active?.pdfUpdated;

  const baseW = poster.theme.size.widthCm * PX_PER_CM;
  const baseH = baseW * (aspect ?? poster.theme.size.heightCm / poster.theme.size.widthCm);
  const fitZoom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return 0.2;
    return Math.max(0.03, Math.min((el.clientWidth - PAD * 2) / baseW, (el.clientHeight - PAD * 2) / baseH));
  }, [baseW, baseH]);

  // In PDF-only view, Canvas is unmounted so PdfView drives Fit-to-window zoom.
  useLayoutEffect(() => {
    if (view !== 'pdf' || !fit || !scrollRef.current) return;
    const apply = () => useUI.getState().set({ zoom: fitZoom() });
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(scrollRef.current);
    return () => ro.disconnect();
  }, [view, fit, fitZoom, version]);

  // Ctrl+wheel zoom & split-view scroll sync
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let syncing = false;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const z0 = useUI.getState().zoom;
      const z1 = Math.max(0.03, Math.min(2, z0 * Math.exp(-e.deltaY * 0.0015)));
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left + el.scrollLeft - PAD;
      const py = e.clientY - r.top + el.scrollTop - PAD;
      useUI.getState().set({ zoom: z1, fit: false });
      requestAnimationFrame(() => {
        el.scrollLeft = (px / z0) * z1 + PAD - (e.clientX - r.left);
        el.scrollTop = (py / z0) * z1 + PAD - (e.clientY - r.top);
      });
    };
    const onScroll = () => {
      if (syncing) return;
      const ui = useUI.getState();
      if (ui.view !== 'split' || !ui.syncScroll) return;
      const maxX = Math.max(1, el.scrollWidth - el.clientWidth);
      const maxY = Math.max(1, el.scrollHeight - el.clientHeight);
      window.dispatchEvent(new CustomEvent('ps-sync-scroll', { detail: { source: 'pdf', rx: el.scrollLeft / maxX, ry: el.scrollTop / maxY } }));
    };
    const onSync = (e: Event) => {
      const d = (e as CustomEvent<{ source: string; rx: number; ry: number }>).detail;
      if (!d || d.source === 'pdf' || !useUI.getState().syncScroll) return;
      syncing = true;
      el.scrollLeft = d.rx * Math.max(0, el.scrollWidth - el.clientWidth);
      el.scrollTop = d.ry * Math.max(0, el.scrollHeight - el.clientHeight);
      requestAnimationFrame(() => {
        syncing = false;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('ps-sync-scroll', onSync);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('ps-sync-scroll', onSync);
    };
  }, [version, missing]);

  useEffect(() => {
    setMissing(false);
    setError(null);
    if (!version) {
      setDoc(null);
      return;
    }
    let cancelled = false;
    const task = pdfjs.getDocument({ url: urls.pdf(slug, mode, version) });
    task.promise.then(
      (d) => !cancelled && (setDoc(d), setError(null), setMissing(false)),
      (e) => {
        if (cancelled) return;
        const msg = String(e?.message ?? e);
        if (/\b404\b|Missing PDF/i.test(msg)) {
          setDoc(null);
          setMissing(true);
        } else {
          setError(msg);
        }
      },
    );
    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [slug, mode, version]);

  const wPx = baseW * zoom;
  useEffect(() => {
    if (!doc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: ReturnType<pdfjs.PDFPageProxy['render']> | null = null;
    const t = setTimeout(async () => {
      const page = await doc.getPage(1);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setAspect(base.height / base.width);
      const dpr = window.devicePixelRatio || 1;
      const scale = Math.min((wPx * dpr) / base.width, 8000 / base.width);
      const vp = page.getViewport({ scale });
      const c = canvasRef.current!;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      renderTask = page.render({ canvas: c, viewport: vp });
      await renderTask.promise.catch(() => undefined);
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(t);
      renderTask?.cancel();
    };
  }, [doc, wPx]);

  const running = draft?.state === 'running' || draft?.state === 'queued' || final?.state === 'running' || final?.state === 'queued';
  const runningStep = draft?.state === 'running' || draft?.state === 'queued' ? draft.step : final?.step;
  const stale = !!revision && active?.pdfRevision !== undefined && active.pdfRevision !== revision;
  const hPx = baseH * zoom;

  if (!version || missing)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-neutral-200/60 text-center">
        <FileText className="size-10 text-neutral-400" />
        <div className="text-sm font-medium text-neutral-700">No PDF yet</div>
        <p className="max-w-xs text-xs text-neutral-500">The PDF is typeset by LaTeX exactly as it will be printed. The first build takes a little longer.</p>
        <Button variant="primary" onClick={() => compileNow('draft')} disabled={running}>
          {running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          {running ? runningStep ?? 'Compiling…' : 'Build PDF'}
        </Button>
      </div>
    );

  const setZoom = (z: number) => useUI.getState().set({ zoom: Math.max(0.03, Math.min(2, z)), fit: false });
  return (
    <div className="relative h-full min-h-0">
      <div
        ref={scrollRef}
        className="scroll-thin h-full overflow-auto bg-neutral-300/60"
        onPointerDown={(e) => {
          if (e.button !== 1) return;
          e.preventDefault();
          const el = scrollRef.current!;
          const sx = e.clientX;
          const sy = e.clientY;
          const sl = el.scrollLeft;
          const st = el.scrollTop;
          const move = (ev: PointerEvent) => {
            el.scrollLeft = sl - (ev.clientX - sx);
            el.scrollTop = st - (ev.clientY - sy);
          };
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
      >
        <div style={{ width: wPx + PAD * 2, height: hPx + PAD * 2, position: 'relative' }}>
          <canvas
            ref={canvasRef}
            style={{ position: 'absolute', left: PAD, top: PAD, width: wPx, height: hPx, opacity: stale ? 0.8 : 1 }}
            className="bg-white shadow-xl transition-opacity"
          />
        </div>
      </div>
      <div className={cx('pointer-events-none absolute inset-x-0 flex justify-center', view === 'split' ? 'top-9' : 'top-3')}>
        {(stale || running || error) && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-neutral-200 bg-white/95 py-1 pr-1 pl-3 text-xs shadow-md backdrop-blur">
            {running ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-accent-700" /> {runningStep ?? 'Compiling…'}
              </>
            ) : error ? (
              <span className="pr-2 text-red-600">Could not display the PDF: {error}</span>
            ) : (
              <>
                <span className="text-neutral-600">PDF is older than your latest changes</span>
                <Button size="sm" variant="primary" onClick={() => compileNow('draft')}>
                  <RefreshCw className="size-3" /> Update
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {view === 'pdf' && (
        <div className="absolute right-4 bottom-4 z-20 flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-white/95 p-0.5 shadow-md backdrop-blur">
          <Tip label="Zoom out" shortcut="Ctrl+−">
            <button aria-label="Zoom out" onClick={() => setZoom(zoom / 1.25)} className="flex size-7 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100">
              <Minus className="size-3.5" />
            </button>
          </Tip>
          <button className="h-7 min-w-14 rounded-md px-1 text-xs tabular-nums hover:bg-neutral-100" onClick={() => setZoom(1 / 3)} title="Show at 1:3 (good for reading)">
            {Math.round(zoom * 100)}%
          </button>
          <Tip label="Zoom in" shortcut="Ctrl++">
            <button aria-label="Zoom in" onClick={() => setZoom(zoom * 1.25)} className="flex size-7 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100">
              <Plus className="size-3.5" />
            </button>
          </Tip>
          <Tip label="Fit poster to window" shortcut="Ctrl+0">
            <button aria-label="Fit poster to window" onClick={() => useUI.getState().set({ fit: true, zoom: fitZoom() })} className="flex size-7 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100">
              <Maximize className={cx('size-3.5', fit && 'text-accent-700')} />
            </button>
          </Tip>
        </div>
      )}
    </div>
  );
}
