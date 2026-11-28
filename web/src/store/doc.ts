import { create } from 'zustand';
import type { Poster } from '@ps/shared';
import { findById } from '@ps/shared';
import { useUI } from './ui';

interface HistoryEntry {
  poster: Poster;
  label: string;
  selection: string | null;
}

interface DocState {
  slug: string | null;
  poster: Poster | null;
  /** Increments on every change; used to know whether the saved file / PDF are current. */
  revision: number;
  savedRevision: number;
  saveError: string | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  groupKey: string | null;
  groupTime: number;
  load: (slug: string, poster: Poster) => void;
  close: () => void;
  /**
   * Apply a change with a human-readable label ("Move image"). Changes with the same `group`
   * key within 800 ms merge into one undo step (typing, dragging a slider).
   */
  apply: (label: string, fn: (draft: Poster) => void, opts?: { group?: string }) => void;
  undo: () => void;
  redo: () => void;
  markSaved: (rev: number, error?: string | null) => void;
}

const MAX_HISTORY = 200;
const GROUP_MS = 800;

export const useDoc = create<DocState>((set, get) => ({
  slug: null,
  poster: null,
  revision: 0,
  savedRevision: 0,
  saveError: null,
  past: [],
  future: [],
  groupKey: null,
  groupTime: 0,

  load: (slug, poster) => set({ slug, poster, revision: 1, savedRevision: 1, past: [], future: [], groupKey: null, saveError: null }),
  close: () => set({ slug: null, poster: null, past: [], future: [] }),

  apply: (label, fn, opts) => {
    const { poster, past, groupKey, groupTime, revision } = get();
    if (!poster) return;
    const draft = structuredClone(poster);
    try {
      fn(draft);
    } catch (e) {
      console.error('Change failed', e);
      return;
    }
    const now = Date.now();
    const merge = !!opts?.group && opts.group === groupKey && now - groupTime < GROUP_MS;
    const entry: HistoryEntry = { poster, label, selection: useUI.getState().selectedId };
    set({
      poster: draft,
      revision: revision + 1,
      past: merge ? past : [...past.slice(-MAX_HISTORY + 1), entry],
      future: [],
      groupKey: opts?.group ?? null,
      groupTime: now,
    });
  },

  undo: () => {
    const { past, future, poster, revision } = get();
    if (!past.length || !poster) return;
    const prev = past[past.length - 1];
    set({
      poster: prev.poster,
      past: past.slice(0, -1),
      future: [{ poster, label: prev.label, selection: useUI.getState().selectedId }, ...future],
      revision: revision + 1,
      groupKey: null,
    });
    restoreSelection(prev.poster, prev.selection);
  },

  redo: () => {
    const { past, future, poster, revision } = get();
    if (!future.length || !poster) return;
    const next = future[0];
    set({
      poster: next.poster,
      future: future.slice(1),
      past: [...past, { poster, label: next.label, selection: useUI.getState().selectedId }],
      revision: revision + 1,
      groupKey: null,
    });
    restoreSelection(next.poster, next.selection);
  },

  markSaved: (rev, error = null) => set((s) => ({ savedRevision: error ? s.savedRevision : Math.max(s.savedRevision, rev), saveError: error })),
}));

function restoreSelection(poster: Poster, id: string | null) {
  const ui = useUI.getState();
  if (ui.editingId && !findById(poster, ui.editingId)) ui.setEditing(null);
  if (id && findById(poster, id)) ui.select(id, true);
  else if (ui.selectedId && !findById(poster, ui.selectedId)) ui.select(null, true);
}

export const undoLabel = (s: DocState) => (s.past.length ? s.past[s.past.length - 1].label : null);
export const redoLabel = (s: DocState) => (s.future.length ? s.future[0].label : null);
