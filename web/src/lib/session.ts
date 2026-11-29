/** Autosave, compile requests and live compile status for the open project. */
import { useEffect } from 'react';
import { toast } from 'sonner';
import { api, urls, type CompileMode, type CompileStatus } from '../api';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';
import { currentFingerprint } from './hash';
import { refreshAssets, refreshBib } from './actions';
import { bibBusy, bibWritten } from './bib';
import { flushPendingEdits } from './pendingEdits';

let saving: Promise<void> | null = null;
let lastDiskPosterMtime = 0;
let lastDiskAssetsMtime = 0;
let lastDiskBibMtime = 0;

export function recordDiskMtimes(m: { posterMtime: number; bibMtime: number; assetsMtime: number }) {
  lastDiskPosterMtime = m.posterMtime;
  lastDiskBibMtime = m.bibMtime;
  lastDiskAssetsMtime = m.assetsMtime;
}

/** Save everything: text still in a field, the poster, and refs.bib writes in progress. */
/**
 * Save the poster and wait for refs.bib writes. Text still in a field is committed first (Save, Build, downloads,
 * leaving the page), except for `background` saves (autosave, auto-compile): those run while the user may still be
 * typing in a field, which commits on its own when left.
 */
export async function saveNow(opts: { background?: boolean } = {}): Promise<void> {
  if (!opts.background) flushPendingEdits();
  while (saving) await saving;
  const { slug, poster, revision, savedRevision } = useDoc.getState();
  if (slug && poster && revision !== savedRevision) {
    saving = api
      .save(slug, poster)
      .then((r) => {
        useDoc.getState().markSaved(revision);
        if (r.saved) lastDiskPosterMtime = Math.max(lastDiskPosterMtime, r.saved);
        useUI.getState().set({ externalChange: false });
      })
      .catch((e) => {
        useDoc.getState().markSaved(revision, (e as Error).message);
      })
      .finally(() => {
        saving = null;
      });
    await saving;
  }
  await bibWritten();
}

declare global {
  interface Window {
    /** Called by the desktop app before it closes, quits or reloads the window (Electron never asks the user). */
    __posterStudioFlush?: () => Promise<void>;
  }
}

export function useAutosave() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = useDoc.subscribe((s, prev) => {
      if (s.revision === prev.revision || !s.slug) return;
      clearTimeout(t);
      t = setTimeout(() => void saveNow({ background: true }), 600);
    });
    const beforeUnload = (e: BeforeUnloadEvent) => {
      flushPendingEdits(); // text still in a field counts as a change
      const { revision, savedRevision } = useDoc.getState();
      if (revision !== savedRevision || bibBusy()) {
        void saveNow();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    const flush = () => saveNow();
    window.__posterStudioFlush = flush;
    return () => {
      unsub();
      clearTimeout(t);
      window.removeEventListener('beforeunload', beforeUnload);
      if (window.__posterStudioFlush === flush) delete window.__posterStudioFlush;
    };
  }, []);
}

/** Check for external changes (e.g. scripts regenerating figures or git pulls) when the window regains focus. */
export function useExternalChangeCheck(slug: string | null) {
  useEffect(() => {
    if (!slug) return;
    let active = true;
    const check = async () => {
      if (!active || saving) return;
      try {
        const m = await api.meta(slug);
        if (!active) return;
        if (lastDiskAssetsMtime && m.assetsMtime > lastDiskAssetsMtime + 500) {
          lastDiskAssetsMtime = m.assetsMtime;
          await refreshAssets();
          toast.info('Updated images reloaded from disk');
        } else if (!lastDiskAssetsMtime) {
          lastDiskAssetsMtime = m.assetsMtime;
        }
        if (lastDiskBibMtime && m.bibMtime > lastDiskBibMtime + 500) {
          lastDiskBibMtime = m.bibMtime;
          await refreshBib();
        } else if (!lastDiskBibMtime) {
          lastDiskBibMtime = m.bibMtime;
        }
        if (lastDiskPosterMtime && m.posterMtime > lastDiskPosterMtime + 1500) {
          useUI.getState().set({ externalChange: true });
        } else if (!lastDiskPosterMtime) {
          lastDiskPosterMtime = m.posterMtime;
        }
      } catch {
        /* ignore transient errors */
      }
    };
    void check();
    const onFocus = () => void check();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [slug]);
}

export async function reloadFromDisk() {
  const slug = useDoc.getState().slug;
  if (!slug) return;
  try {
    const [p, m] = await Promise.all([api.load(slug), api.meta(slug)]);
    recordDiskMtimes(m);
    useDoc.getState().load(slug, p);
    useUI.getState().set({ externalChange: false });
    await Promise.all([refreshAssets(), refreshBib()]);
    toast.success('Reloaded latest files from disk');
  } catch (e) {
    toast.error(`Could not reload: ${(e as Error).message}`);
  }
}

/** Read the image list and refs.bib from disk (when not read yet, or `fresh`), for the build fingerprint. */
async function loadBuildInputs(fresh: boolean) {
  const ui = useUI.getState();
  await Promise.all([fresh || !ui.assetsLoaded ? refreshAssets() : null, fresh || !ui.bibLoaded ? refreshBib() : null]);
}

export async function compileNow(mode: CompileMode = 'draft', opts: { background?: boolean } = {}): Promise<boolean> {
  await saveNow(opts);
  const { slug, saveError } = useDoc.getState();
  if (!slug) return false;
  await loadBuildInputs(false).catch(() => undefined);
  const revision = currentFingerprint();
  if (saveError) {
    toast.error(`Can't compile: saving failed (${saveError})`);
    return false;
  }
  try {
    await api.compile(slug, mode, revision);
    return true;
  } catch (e) {
    toast.error(`Compile failed to start: ${(e as Error).message}`);
    return false;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Fetch a download URL cleanly (shows an error toast on 404/500 instead of navigating away). */
export async function downloadFile(url: string, filename: string, saveFirst = false) {
  try {
    if (saveFirst) {
      await saveNow();
      const { saveError } = useDoc.getState();
      if (saveError) throw new Error(`Saving failed: ${saveError}`);
    }
    const r = await fetch(url);
    if (!r.ok) {
      let msg = `${r.status} ${r.statusText}`;
      try {
        msg = (await r.json()).error ?? msg;
      } catch {
        /* not json */
      }
      throw new Error(msg);
    }
    triggerDownload(await r.blob(), filename);
  } catch (e) {
    toast.error(`Download failed: ${(e as Error).message}`);
  }
}

/** Save pending edits before packaging the editor and the current project. */
export async function downloadStandalone() {
  const id = toast.loading('Saving and preparing the standalone ZIP…');
  try {
    await saveNow();
    const { slug, saveError } = useDoc.getState();
    if (saveError) throw new Error(`Saving failed: ${saveError}`);
    if (!slug) throw new Error('No poster is open.');
    const blob = await api.standaloneZip(slug);
    triggerDownload(blob, `${slug}-standalone.zip`);
    toast.success('Standalone ZIP ready, with startup scripts and instructions', { id });
  } catch (e) {
    toast.error(`Could not export: ${(e as Error).message}`, { id });
  }
}

/** Ensure a current final-quality PDF exists, then download it (or a margin/PNG derivative). */
async function ensureFinalAndDownload(urlOf: (slug: string, v?: number) => string, filenameOf: (slug: string) => string, readyMsg: string) {
  const slug = useDoc.getState().slug;
  if (!slug) return;
  await saveNow();
  // The print PDF must match what is on disk now (references, images regenerated by scripts), not what was
  // last seen: read both again before deciding that the existing PDF is current.
  try {
    await loadBuildInputs(true);
  } catch (e) {
    toast.error(`Could not check the poster files: ${(e as Error).message}`);
    return;
  }
  const rev = currentFingerprint();
  const st = useUI.getState().compile.final;
  if (rev && st?.pdfRevision === rev && st.pdfUpdated && st.state !== 'running' && st.state !== 'queued') {
    await downloadFile(urlOf(slug, st.pdfUpdated), filenameOf(slug));
    return;
  }
  const id = toast.loading('Building the print-quality PDF (full-resolution images)… this can take a minute.');
  const startedAt = Date.now() - 50;
  const started = await compileNow('final');
  if (!started) {
    toast.dismiss(id);
    return;
  }
  let sawActive = false;
  const unsub = useUI.subscribe((s) => {
    const f = s.compile.final;
    if (!f) return;
    if (f.revision === rev && (f.state === 'running' || f.state === 'queued')) {
      sawActive = true;
      return;
    }
    const freshDone = f.revision === rev && (sawActive || (f.finishedAt ?? 0) >= startedAt);
    if (!freshDone || (f.state !== 'done' && f.state !== 'failed')) return;
    unsub();
    if (f.state === 'done') {
      toast.success(readyMsg, { id });
      void downloadFile(urlOf(slug, f.pdfUpdated), filenameOf(slug));
    } else {
      toast.error('The print PDF could not be built. See Layout & errors.', {
        id,
        action: { label: 'Show', onClick: () => useUI.getState().set({ leftTab: 'health', leftOpen: true }) },
      });
    }
  });
}

/** Compile the print-quality PDF (if outdated) and download it, optionally with a white margin. */
export async function downloadFinal(marginCm?: number) {
  await ensureFinalAndDownload(
    (slug, v) => (marginCm ? urls.pdfMargins(slug, 'final', marginCm) : urls.pdf(slug, 'final', v, true)),
    (slug) => (marginCm ? `${slug}-margins.pdf` : `${slug}.pdf`),
    marginCm ? 'Print PDF with margin ready' : 'Print PDF ready',
  );
}

/** Compile the print-quality PDF (if outdated) and download it rendered as a high-res PNG. */
export async function downloadFinalPng(dpi = 150) {
  await ensureFinalAndDownload(
    (slug) => urls.png(slug, 'final', dpi),
    (slug) => `${slug}-${dpi}dpi.png`,
    `PNG (${dpi} dpi) ready`,
  );
}

export function useCompileEvents(slug: string | null) {
  useEffect(() => {
    if (!slug) return;
    const es = new EventSource(urls.events(slug));
    let prevState: Record<string, string | undefined> = {};
    es.onmessage = (m) => {
      const st = JSON.parse(m.data) as CompileStatus;
      const ui = useUI.getState();
      ui.set({ compile: { ...ui.compile, [st.mode]: st } });
      const before = prevState[st.mode];
      prevState = { ...prevState, [st.mode]: st.state };
      if (before === 'running' && st.state === 'failed' && st.mode === 'draft') {
        const n = st.diagnostics.filter((d) => d.severity === 'error').length;
        toast.error(`LaTeX found ${n || 'a'} problem${n === 1 ? '' : 's'}`, {
          action: { label: 'Show', onClick: () => useUI.getState().set({ leftTab: 'health' }) },
        });
      }
    };
    return () => es.close();
  }, [slug]);
}

/** Automatically refresh the PDF a few seconds after the user stops editing (when enabled). */
export function useAutoCompile() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = useDoc.subscribe((s, prev) => {
      if (s.revision === prev.revision) return;
      const ui = useUI.getState();
      if (!ui.autoCompile || ui.view === 'preview') return;
      clearTimeout(t);
      t = setTimeout(() => void compileNow('draft', { background: true }), 2500);
    });
    return () => {
      unsub();
      clearTimeout(t);
    };
  }, []);
}
