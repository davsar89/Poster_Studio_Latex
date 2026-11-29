import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { findById } from '@ps/shared';
import { api, type ToolInfo } from '../api';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';
import { useDialogs } from '../store/dialogs';
import { useAutosave, useCompileEvents, useAutoCompile, useExternalChangeCheck, compileNow, saveNow, reloadFromDisk, recordDiskMtimes } from '../lib/session';
import { deleteById, duplicateById, insertImages, nudgeById, refreshAssets, refreshBib, saveVersion, uploadFiles } from '../lib/actions';
import { startEditing } from './canvas/ElementView';
import { TopBar } from './TopBar';
import { FormatBar } from './FormatBar';
import { Sidebar } from './sidebar/Sidebar';
import { Canvas } from './canvas/Canvas';
import { PdfView } from './PdfView';
import { Inspector } from './inspector/Inspector';
import { Dialogs } from './dialogs/Dialogs';
import { navigate } from '../lib/nav';

export function Editor({ slug }: { slug: string }) {
  const loaded = useDoc((s) => s.slug === slug && !!s.poster);
  const view = useUI((s) => s.view);
  const externalChange = useUI((s) => s.externalChange);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<ToolInfo[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    useUI.getState().set({ compile: {}, health: [], assets: [], bib: [], bibText: '', assetsLoaded: false, bibLoaded: false, externalChange: false });
    useUI.getState().select(null);
    api
      .load(slug)
      .then((p) => {
        if (cancelled) return;
        useDoc.getState().load(slug, p);
        void api.meta(slug).then(recordDiskMtimes).catch(() => undefined);
        void refreshAssets();
        void refreshBib();
      })
      .catch((e) => setError((e as Error).message));
    void api.setup().then(setSetup).catch(() => undefined);
    return () => {
      cancelled = true;
      void saveNow();
    };
  }, [slug]);

  useAutosave();
  useAutoCompile();
  useCompileEvents(loaded ? slug : null);
  useExternalChangeCheck(loaded ? slug : null);
  useShortcuts();

  if (error)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-sm text-red-700">Could not open this poster: {error}</p>
        <button className="text-sm text-accent-700 underline" onClick={() => navigate('/')}>
          Back to all posters
        </button>
      </div>
    );
  if (!loaded)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-neutral-500">
        <Loader2 className="size-5 animate-spin" /> Opening poster…
      </div>
    );

  const missingTex = setup?.find((t) => t.name === 'pdflatex' && !t.found);
  return (
    <div className="flex h-full flex-col">
      <TopBar />
      {missingTex && (
        <div className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          <AlertTriangle className="size-4" /> LaTeX (pdflatex) was not found, so PDFs can't be built. {missingTex.hint}
        </div>
      )}
      {externalChange && (
        <div className="flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900">
          <RefreshCw className="size-3.5" />
          <span className="flex-1">This poster was modified on disk outside this tab. Reload to pick up external edits, or keep editing to overwrite.</span>
          <button className="rounded bg-sky-700 px-2 py-0.5 font-medium text-white hover:bg-sky-800" onClick={() => void reloadFromDisk()}>
            Reload from disk
          </button>
          <button className="rounded px-1.5 py-0.5 text-sky-700 hover:bg-sky-100" onClick={() => useUI.getState().set({ externalChange: false })}>
            Dismiss
          </button>
        </div>
      )}
      <FormatBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1">
          {(view === 'preview' || view === 'split') && (
            <section className="relative min-w-0 flex-1" aria-label="Layout preview">
              {view === 'split' && <PaneLabel>Layout preview (editable, approximate)</PaneLabel>}
              <Canvas />
            </section>
          )}
          {(view === 'pdf' || view === 'split') && (
            <section className="relative min-w-0 flex-1 border-l border-neutral-300" aria-label="Compiled PDF">
              {view === 'split' && <PaneLabel>Compiled PDF (exact)</PaneLabel>}
              <PdfView />
            </section>
          )}
        </main>
        <Inspector />
      </div>
      <Dialogs />
    </div>
  );
}

function PaneLabel({ children }: { children: React.ReactNode }) {
  return <div className="pointer-events-none absolute top-2 left-3 z-10 rounded bg-white/85 px-1.5 py-0.5 text-[0.6875rem] font-medium text-neutral-500 shadow-sm">{children}</div>;
}

function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.closest?.('.ProseMirror')) return false; // rich text: our global undo applies
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.tagName === 'MATH-FIELD' || !!el.closest?.('.cm-editor') || el.isContentEditable;
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const ui = useUI.getState();
      const doc = useDoc.getState();
      const typing = isTypingTarget(e.target);
      const dialogOpen = !!document.querySelector('[role="dialog"]');
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !typing && !dialogOpen) {
        e.preventDefault();
        if (e.shiftKey) doc.redo();
        else doc.undo();
        return;
      }
      if (mod && key === 'y' && !typing && !dialogOpen) {
        e.preventDefault();
        doc.redo();
        return;
      }
      if (mod && key === 'enter') {
        e.preventDefault();
        void compileNow('draft');
        return;
      }
      if (mod && key === 's') {
        e.preventDefault();
        saveVersion();
        return;
      }
      if (mod && (key === 'f' || key === 'h') && !dialogOpen) {
        e.preventDefault();
        useDialogs.getState().set({ findOpen: true });
        return;
      }
      if (mod && e.key === '\\' && !dialogOpen) {
        e.preventDefault();
        const bothClosed = !ui.leftOpen && !ui.rightOpen;
        ui.set({ leftOpen: bothClosed, rightOpen: bothClosed });
        return;
      }
      if (mod && key === '0') {
        e.preventDefault();
        ui.set({ fit: true });
        return;
      }
      if (mod && (key === '=' || key === '+' || key === '-')) {
        e.preventDefault();
        ui.set({ zoom: Math.max(0.03, Math.min(2, ui.zoom * (key === '-' ? 0.8 : 1.25))), fit: false });
        return;
      }
      if (mod && key === 'm' && ui.editingId) {
        e.preventDefault();
        const ed = useDialogs.getState().activeEditor;
        if (ed) {
          const { from, to } = ed.state.selection;
          useDialogs.getState().set({
            math: {
              latex: ed.state.doc.textBetween(from, to),
              display: false,
              title: 'Inline math',
              onSave: (latex) => ed.chain().focus().insertContentAt({ from, to }, { type: 'inlineMath', attrs: { latex } }).run(),
            },
          });
        }
        return;
      }
      if (typing || ui.editingId || dialogOpen) return;

      const sel = ui.selectedId;
      if (e.key === '?' || (e.shiftKey && key === '/')) {
        ui.set({ shortcutsOpen: true });
        return;
      }
      if (!sel) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteById(sel);
      } else if (mod && key === 'd') {
        e.preventDefault();
        duplicateById(sel);
      } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        nudgeById(sel, e.key === 'ArrowUp' ? -1 : 1);
      } else if (e.key === 'Enter') {
        const f = findById(doc.poster!, sel);
        if (f?.kind === 'element') {
          e.preventDefault();
          startEditing(f.element);
        }
      } else if (e.key === 'Escape') {
        const f = findById(doc.poster!, sel);
        // Escape walks up: element → its section → nothing
        ui.select(f?.kind === 'element' ? f.block.id : null);
      } else if (key === 'f' && !mod) {
        ui.focus(sel);
      }
    };

    // Paste images from the clipboard onto the poster (after the selection)
    const onPaste = async (e: ClipboardEvent) => {
      if (isTypingTarget(e.target) || useUI.getState().editingId) return;
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      const named = files.map((f, i) => new File([f], f.name && f.name !== 'image.png' ? f.name : `pasted-${Date.now()}-${i}.png`, { type: f.type }));
      const names = await uploadFiles(named);
      if (names.length) {
        insertImages(names);
        toast.success('Image pasted');
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, []);
}
