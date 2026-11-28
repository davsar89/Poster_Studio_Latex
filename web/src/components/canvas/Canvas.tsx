import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Popover } from 'radix-ui';
import { ArrowDown, ArrowUp, Copy, GripVertical, Maximize, Minus, Pencil, Plus, Trash2, ZoomIn } from 'lucide-react';
import { findById, type Poster } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { PosterView } from './PosterView';
import { PX_PER_CM } from '../../lib/poster';
import { remPx } from '../../lib/uiScale';
import { computeDrop, currentDrag, setCurrentDrag, MIME_ASSET, MIME_NODE, type DragPayload, type DropAction } from './dnd';
import * as ops from '../../store/ops';
import { deleteById, duplicateById, insertImages, moveBeside, nudgeById, placeImageBeside, TYPE_LABEL, uploadFiles } from '../../lib/actions';
import { startEditing } from './ElementView';
import { InsertList } from '../InsertMenu';
import { cx, Tip } from '../ui/primitives';

const PAD = 48; // px around the poster in the scroll area

export function Canvas() {
  const poster = useDoc((s) => s.poster)!;
  const slug = useDoc((s) => s.slug)!;
  const zoom = useUI((s) => s.zoom);
  const fit = useUI((s) => s.fit);
  const focusRequest = useUI((s) => s.focusRequest);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wPx = poster.theme.size.widthCm * PX_PER_CM;
  const hPx = poster.theme.size.heightCm * PX_PER_CM;

  // Fit to the available area
  const fitZoom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return 0.2;
    return Math.max(0.03, Math.min((el.clientWidth - PAD * 2) / wPx, (el.clientHeight - PAD * 2) / hPx));
  }, [wPx, hPx]);
  useLayoutEffect(() => {
    if (!fit) return;
    const apply = () => useUI.getState().set({ zoom: fitZoom() });
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(scrollRef.current!);
    return () => ro.disconnect();
  }, [fit, fitZoom]);

  // Ctrl/⌘ + wheel zooms around the pointer; middle-button or Space+drag pans; sync scroll in split view
  const [spaceDown, setSpaceDown] = useState(false);
  const [panning, setPanning] = useState(false);
  useEffect(() => {
    const isInput = (t: EventTarget | null) => {
      const n = t as HTMLElement | null;
      return !!n && (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.tagName === 'MATH-FIELD' || n.isContentEditable || !!n.closest?.('.ProseMirror,.cm-editor'));
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isInput(e.target) && !useUI.getState().editingId) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    const blur = () => setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current!;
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
      window.dispatchEvent(new CustomEvent('ps-sync-scroll', { detail: { source: 'canvas', rx: el.scrollLeft / maxX, ry: el.scrollTop / maxY } }));
    };
    const onSync = (e: Event) => {
      const d = (e as CustomEvent<{ source: string; rx: number; ry: number }>).detail;
      if (!d || d.source === 'canvas' || !useUI.getState().syncScroll) return;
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
  }, []);

  // Focus mode: zoom smoothly onto a block/element so it can be edited at a readable size
  useEffect(() => {
    if (!focusRequest) return;
    const el = scrollRef.current!;
    const node = el.querySelector<HTMLElement>(`[data-block-id="${focusRequest.id}"],[data-el-id="${focusRequest.id}"],[data-column-id="${focusRequest.id}"]`);
    if (!node) return;
    const z0 = useUI.getState().zoom;
    const r = node.getBoundingClientRect();
    const sr = el.getBoundingClientRect();
    // position in unscaled poster px
    const x = (r.left - sr.left + el.scrollLeft - PAD) / z0;
    const y = (r.top - sr.top + el.scrollTop - PAD) / z0;
    const w = r.width / z0;
    const z1 = Math.max(z0, Math.min(1.1, (el.clientWidth * 0.62) / w));
    useUI.getState().set({ zoom: z1, fit: false });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.scrollTo({ left: Math.max(0, x * z1 + PAD - (el.clientWidth - w * z1) / 2), top: Math.max(0, y * z1 + PAD - 40), behavior: 'smooth' });
      });
    });
  }, [focusRequest]);

  const onPointerDownPan = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 1 && !(e.button === 0 && spaceDown)) return;
    e.preventDefault();
    const el = scrollRef.current!;
    const sx = e.clientX;
    const sy = e.clientY;
    const sl = el.scrollLeft;
    const st = el.scrollTop;
    setPanning(true);
    const move = (ev: PointerEvent) => {
      el.scrollLeft = sl - (ev.clientX - sx);
      el.scrollTop = st - (ev.clientY - sy);
    };
    const up = () => {
      setPanning(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // ---- drag & drop
  const onDragOver = (e: DragEvent) => {
    const drag: DragPayload | null = currentDrag ?? (e.dataTransfer.types.includes('Files') ? { kind: 'files' } : null);
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = drag.kind === 'files' || drag.kind === 'asset' ? 'copy' : 'move';
    const res = computeDrop(poster, e.clientX, e.clientY, drag);
    useUI.getState().set({ drop: res?.indicator ?? null });
  };
  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    const drag: DragPayload | null = currentDrag ?? (e.dataTransfer.files.length ? { kind: 'files' } : null);
    const res = drag ? computeDrop(poster, e.clientX, e.clientY, drag) : null;
    useUI.getState().set({ drop: null, dragging: false });
    setCurrentDrag(null);
    if (!drag || !res) return;
    await performDrop(drag, res.action, [...e.dataTransfer.files]);
  };

  return (
    <div className="relative h-full min-h-0">
    <div
      ref={scrollRef}
      className={cx(
        'scroll-thin relative h-full overflow-auto bg-[radial-gradient(circle,#d4d4d4_1px,transparent_1px)] [background-size:16px_16px]',
        panning ? 'cursor-grabbing select-none' : spaceDown && 'cursor-grab select-none',
      )}
      onPointerDownCapture={onPointerDownPan}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) useUI.getState().set({ drop: null });
      }}
      onDrop={onDrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) useUI.getState().select(null);
      }}
      onMouseLeave={() => useUI.getState().setHover(null)}
    >
      <div style={{ width: wPx * zoom + PAD * 2, height: hPx * zoom + PAD * 2, position: 'relative' }} onClick={(e) => e.target === e.currentTarget && useUI.getState().select(null)}>
        <div style={{ position: 'absolute', left: PAD, top: PAD, transform: `scale(${zoom})`, transformOrigin: '0 0', ['--ui-k' as any]: 1 / zoom }}>
          <PosterView poster={poster} slug={slug} interactive />
        </div>
      </div>
      <ColumnDividers />
      <SelectionChrome />
      <ImageResizeHandle />
      <DropIndicatorView />
    </div>
    <ZoomControls fitZoom={fitZoom} />
    </div>
  );
}

async function performDrop(drag: DragPayload, action: DropAction, files: File[]) {
  const { apply } = useDoc.getState();
  if (drag.kind === 'block' && action.type === 'block') {
    apply('Move section', (p) => ops.moveBlock(p, drag.id, action.columnId, action.index));
    return;
  }
  if (drag.kind === 'element') {
    if (action.type === 'into') apply('Move', (p) => ops.moveElement(p, drag.id, action.containerId, action.index));
    if (action.type === 'beside') moveBeside(drag.id, action.targetId, action.side);
    return;
  }
  let names: string[] = [];
  if (drag.kind === 'asset') names = [drag.name];
  if (drag.kind === 'files') names = await uploadFiles(files.filter((f) => /\.(png|jpe?g|pdf|eps|svg|gif|webp|tiff?)$/i.test(f.name)));
  if (!names.length) return;
  if (action.type === 'into') insertImages(names, { containerId: action.containerId, index: action.index });
  if (action.type === 'beside') {
    placeImageBeside(names[0], action.targetId, action.side);
    if (names.length > 1) insertImages(names.slice(1));
  }
}

function DropIndicatorView() {
  const drop = useUI((s) => s.drop);
  if (!drop) return null;
  return (
    <div
      className={cx('pointer-events-none fixed z-40 rounded-full bg-sel shadow-[0_0_0_3px_rgba(37,99,235,0.25)]')}
      style={{ left: drop.x, top: drop.y, width: drop.w, height: drop.h }}
    >
      {drop.label && (
        <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-sel px-1.5 py-0.5 text-[0.6875rem] whitespace-nowrap text-white">{drop.label}</span>
      )}
    </div>
  );
}

/** Drag handles between poster columns to change their widths. */
function ColumnDividers() {
  const poster = useDoc((s) => s.poster)!;
  const dragging = useUI((s) => s.dragging);
  const editing = useUI((s) => s.editingId);
  const rects = useNodeRects('[data-column-id]', poster.columns.length);
  if (dragging || editing || rects.length < 2) return null;
  return (
    <>
      {rects.slice(0, -1).map((r, i) => {
        const next = rects[i + 1];
        const x = (r.right + next.left) / 2;
        return (
          <Tip key={i} label="Drag to change column widths" side="top">
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={`Resize columns ${i + 1} and ${i + 2}`}
              className="group fixed z-20 flex w-3 -translate-x-1/2 cursor-col-resize justify-center"
              style={{ left: x, top: r.top, height: r.height }}
              onPointerDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const total = rects[rects.length - 1].right - rects[0].left;
                const p0 = useDoc.getState().poster!;
                const sum = p0.columns.reduce((a, c) => a + c.width, 0);
                const [wa, wb] = [p0.columns[i].width, p0.columns[i + 1].width];
                const move = (ev: PointerEvent) => {
                  if (ev.buttons === 0) return up(); // button released outside the window
                  const d = ((ev.clientX - startX) / total) * sum;
                  const min = sum * 0.12;
                  const a = Math.max(min, Math.min(wa + wb - min, wa + d));
                  useDoc.getState().apply(
                    'Resize columns',
                    (p) => {
                      p.columns[i].width = a;
                      p.columns[i + 1].width = wa + wb - a;
                    },
                    { group: `coldiv:${i}` },
                  );
                };
                const up = () => {
                  window.removeEventListener('pointermove', move);
                  window.removeEventListener('pointerup', up);
                  window.removeEventListener('pointercancel', up);
                };
                window.addEventListener('pointermove', move);
                window.addEventListener('pointerup', up);
                window.addEventListener('pointercancel', up);
              }}
            >
              <div className="h-full w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-sel" />
            </div>
          </Tip>
        );
      })}
    </>
  );
}

/** Corner handle on the selected image: drag to resize (aspect ratio is always kept). */
function ImageResizeHandle() {
  const poster = useDoc((s) => s.poster)!;
  const sel = useUI((s) => s.selectedId);
  const dragging = useUI((s) => s.dragging);
  const f = sel ? findById(poster, sel) : null;
  const isImg = f?.kind === 'element' && f.element.type === 'image' && !!f.element.asset;
  const rect = useNodeRect(isImg ? `[data-img-for="${sel}"]` : null);
  if (!isImg || !rect || dragging || f.element.type !== 'image') return null;
  const el = f.element;
  return (
    <Tip label="Drag to resize" side="right">
      <div
        className="fixed z-30 size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize rounded-sm border-2 border-white bg-sel shadow"
        style={{ left: rect.right, top: rect.bottom }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const startX = e.clientX;
          const w0 = rect.width;
          const pct0 = el.widthPct;
          const k = el.align === 'center' ? 2 : 1; // centred images grow on both sides
          const move = (ev: PointerEvent) => {
            if (ev.buttons === 0) return up(); // button released outside the window
            const w = Math.max(10, w0 + (ev.clientX - startX) * k);
            const pct = Math.round(Math.max(10, Math.min(150, (pct0 * w) / w0)));
            useDoc.getState().apply(
              'Resize image',
              (p) => {
                const g = findById(p, el.id);
                if (g?.kind === 'element' && g.element.type === 'image') g.element.widthPct = pct;
              },
              { group: `w:${el.id}` },
            );
          };
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
          window.addEventListener('pointercancel', up);
        }}
      />
    </Tip>
  );
}

/** Screen rects of all nodes matching a selector, tracked every frame. */
function useNodeRects(selector: string, n: number) {
  const [rects, setRects] = useState<DOMRect[]>([]);
  useEffect(() => {
    let raf = 0;
    let last = '';
    const tick = () => {
      const rs = [...document.querySelectorAll(selector)].map((x) => x.getBoundingClientRect());
      const k = rs.map((r) => `${r.x|0},${r.y|0},${r.width|0},${r.height|0}`).join(';');
      if (k !== last) {
        last = k;
        setRects(rs);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [selector, n]);
  return rects;
}

/** Tracks the screen rect of a poster node every frame while it exists. */
function useNodeRect(selector: string | null) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!selector) return void setRect(null);
    let raf = 0;
    let last = '';
    const tick = () => {
      const n = document.querySelector(selector);
      const r = n?.getBoundingClientRect() ?? null;
      const k = r ? `${r.x}|${r.y}|${r.width}|${r.height}` : '';
      if (k !== last) {
        last = k;
        setRect(r);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [selector]);
  return rect;
}

function nodeSelector(poster: Poster, id: string | null) {
  if (!id) return null;
  const f = findById(poster, id);
  if (!f) return null;
  if (f.kind === 'element') return `[data-el-id="${id}"]`;
  if (f.kind === 'block') return `[data-block-id="${id}"]`;
  return `[data-column-id="${id}"]`;
}

/** Screen-space toolbar for the selected item (never scaled with the poster). */
function SelectionChrome() {
  const poster = useDoc((s) => s.poster)!;
  const selectedId = useUI((s) => s.selectedId);
  const editingId = useUI((s) => s.editingId);
  const dragging = useUI((s) => s.dragging);
  const f = selectedId ? findById(poster, selectedId) : null;
  const rect = useNodeRect(nodeSelector(poster, selectedId));
  if (!f || !rect || dragging || f.kind === 'column' || editingId === selectedId) return null;
  const isEl = f.kind === 'element';
  const label = isEl ? TYPE_LABEL[f.element.type] : 'Section';
  const top = Math.max(rect.top - 2.4 * remPx(), 4);
  const container = isEl ? f.container.id : f.column.id;
  const index = f.index;

  const startDrag = (e: DragEvent) => {
    const payload: DragPayload = { kind: isEl ? 'element' : 'block', id: selectedId! };
    setCurrentDrag(payload);
    e.dataTransfer.setData(MIME_NODE, selectedId!);
    e.dataTransfer.effectAllowed = 'move';
    const node = document.querySelector<HTMLElement>(nodeSelector(poster, selectedId)!);
    if (node) e.dataTransfer.setDragImage(node, 10, 10);
    useUI.getState().set({ dragging: true });
  };

  return (
    <>
      <div
        className="fixed z-30 flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-white p-0.5 shadow-lg"
        style={{ left: Math.max(rect.left, 4), top }}
        onClick={(e) => e.stopPropagation()}
      >
        <Tip label="Drag to move (drop on the left/right edge of something to place side by side)">
          <span
            draggable
            onDragStart={startDrag}
            onDragEnd={() => {
              setCurrentDrag(null);
              useUI.getState().set({ dragging: false, drop: null });
            }}
            className="flex h-7 cursor-grab items-center gap-1 rounded-md px-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 active:cursor-grabbing"
          >
            <GripVertical className="size-4 text-neutral-400" />
            {label}
          </span>
        </Tip>
        <div className="mx-0.5 h-5 w-px bg-neutral-200" />
        {isEl && f.element.type !== 'split' && f.element.type !== 'flow' && f.element.type !== 'spacer' && f.element.type !== 'references' && editingId !== selectedId && (
          <ToolBtn label="Edit" shortcut="Enter" onClick={() => startEditing(f.element)}>
            <Pencil className="size-3.5" />
          </ToolBtn>
        )}
        {f.kind === 'block' && (
          <ToolBtn label="Zoom to this section" shortcut="F" onClick={() => useUI.getState().focus(selectedId!)}>
            <ZoomIn className="size-3.5" />
          </ToolBtn>
        )}
        <ToolBtn label="Move up" shortcut="Alt+↑" onClick={() => nudgeById(selectedId!, -1)}>
          <ArrowUp className="size-3.5" />
        </ToolBtn>
        <ToolBtn label="Move down" shortcut="Alt+↓" onClick={() => nudgeById(selectedId!, 1)}>
          <ArrowDown className="size-3.5" />
        </ToolBtn>
        <ToolBtn label="Duplicate" shortcut="Ctrl+D" onClick={() => duplicateById(selectedId!)}>
          <Copy className="size-3.5" />
        </ToolBtn>
        <ToolBtn label="Delete" shortcut="Del" onClick={() => deleteById(selectedId!)} danger>
          <Trash2 className="size-3.5" />
        </ToolBtn>
      </div>
      {isEl && editingId !== selectedId && (
        <>
          <InsertHandle x={rect.left + rect.width / 2} y={rect.top} containerId={container} index={index} where="above" />
          <InsertHandle x={rect.left + rect.width / 2} y={rect.bottom} containerId={container} index={index + 1} where="below" />
        </>
      )}
      {f.kind === 'block' && <InsertHandle x={rect.left + rect.width / 2} y={rect.bottom} containerId={f.block.id} index={f.block.content.length} where="at the end of this section" />}
    </>
  );
}

function ToolBtn({ label, shortcut, onClick, children, danger }: { label: string; shortcut?: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <Tip label={label} shortcut={shortcut}>
      <button
        aria-label={label}
        onClick={onClick}
        className={cx('flex size-7 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100', danger && 'hover:bg-red-50 hover:text-red-600')}
      >
        {children}
      </button>
    </Tip>
  );
}

function InsertHandle({ x, y, containerId, index, where }: { x: number; y: number; containerId: string; index: number; where: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tip label={`Insert ${where}`}>
        <Popover.Trigger asChild>
          <button
            data-insert-handle="1"
            aria-label={`Insert ${where}`}
            className="fixed z-30 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white bg-sel text-white shadow-md transition-transform hover:scale-110"
            style={{ left: x, top: y }}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => {
              // The handle appears under the pointer when the first click of a double-click selects an
              // element: the double-click was meant for the text or caption underneath, so pass it on.
              e.stopPropagation();
              setOpen(false);
              const under = document
                .elementsFromPoint(e.clientX, e.clientY)
                .find((n) => !(n as HTMLElement).closest?.('[data-insert-handle]'));
              under?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: e.clientX, clientY: e.clientY }));
            }}
          >
            <Plus className="size-3.5" />
          </button>
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Content sideOffset={8} className="z-50 w-72 rounded-lg border border-neutral-200 bg-white p-1.5 shadow-xl" onClick={(e) => e.stopPropagation()}>
          <InsertList target={{ containerId, index }} onDone={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ZoomControls({ fitZoom }: { fitZoom: () => number }) {
  const zoom = useUI((s) => s.zoom);
  const fit = useUI((s) => s.fit);
  const set = (z: number) => useUI.getState().set({ zoom: Math.max(0.03, Math.min(2, z)), fit: false });
  return (
    <div className="absolute right-4 bottom-4 z-20 flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-white/95 p-0.5 shadow-md backdrop-blur">
      <ToolBtn label="Zoom out" shortcut="Ctrl+−" onClick={() => set(zoom / 1.25)}>
        <Minus className="size-3.5" />
      </ToolBtn>
      <button className="h-7 min-w-14 rounded-md px-1 text-xs tabular-nums hover:bg-neutral-100" onClick={() => set(1 / 3)} title="Show at 1:3 (good for reading)">
        {Math.round(zoom * 100)}%
      </button>
      <ToolBtn label="Zoom in" shortcut="Ctrl++" onClick={() => set(zoom * 1.25)}>
        <Plus className="size-3.5" />
      </ToolBtn>
      <ToolBtn label="Fit poster to window" shortcut="Ctrl+0" onClick={() => useUI.getState().set({ fit: true, zoom: fitZoom() })}>
        <Maximize className={cx('size-3.5', fit && 'text-accent-700')} />
      </ToolBtn>
    </div>
  );
}
