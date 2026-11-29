import { create } from 'zustand';
import type { BibEntry } from '@ps/shared';
import type { AssetInfo, CompileStatus } from '../api';

export type ViewMode = 'preview' | 'pdf' | 'split';
export type LeftTab = 'outline' | 'insert' | 'assets' | 'references' | 'health';
export type RightTab = 'selection' | 'poster' | 'theme' | 'advanced';

/** Live measurements of the layout preview (poster units = cm). */
export interface ColumnHealth {
  index: number;
  id: string;
  naturalCm: number;
  availableCm: number;
}

export interface DropIndicator {
  /** viewport rect of the indicator line / box */
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'line' | 'box' | 'side';
  label?: string;
}

interface UIState {
  selectedId: string | null;
  editingId: string | null;
  hoverId: string | null;
  view: ViewMode;
  zoom: number; // canvas scale (screen px per poster px)
  fit: boolean;
  focusRequest: { id: string; n: number } | null;
  leftTab: LeftTab;
  rightTab: RightTab;
  leftOpen: boolean;
  rightOpen: boolean;
  syncScroll: boolean;
  externalChange: boolean;
  assets: AssetInfo[];
  assetsVersion: number;
  bib: BibEntry[];
  bibText: string;
  /** The open poster's image list and refs.bib have been read (the build fingerprint needs both). */
  assetsLoaded: boolean;
  bibLoaded: boolean;
  compile: { draft?: CompileStatus; final?: CompileStatus };
  health: ColumnHealth[];
  drop: DropIndicator | null;
  dragging: boolean;
  autoCompile: boolean;
  shortcutsOpen: boolean;
  select: (id: string | null, keepTab?: boolean) => void;
  setEditing: (id: string | null) => void;
  setHover: (id: string | null) => void;
  set: (patch: Partial<UIState>) => void;
  focus: (id: string) => void;
}

const stored = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};

export const useUI = create<UIState>((set) => ({
  selectedId: null,
  editingId: null,
  hoverId: null,
  view: stored('ps.view', 'preview') as ViewMode,
  zoom: 0.2,
  fit: true,
  focusRequest: null,
  leftTab: 'outline',
  rightTab: 'selection',
  leftOpen: stored('ps.leftOpen', '1') !== '0',
  rightOpen: stored('ps.rightOpen', '1') !== '0',
  syncScroll: stored('ps.syncScroll', '1') !== '0',
  externalChange: false,
  assets: [],
  assetsVersion: 1,
  bib: [],
  bibText: '',
  assetsLoaded: false,
  bibLoaded: false,
  compile: {},
  health: [],
  drop: null,
  dragging: false,
  autoCompile: stored('ps.autoCompile', '0') === '1',
  shortcutsOpen: false,
  select: (id, keepTab = false) =>
    set((s) => ({
      selectedId: id,
      editingId: s.editingId && s.editingId !== id ? null : s.editingId,
      rightTab: !keepTab && id && s.rightTab !== 'selection' && s.rightTab !== 'advanced' ? 'selection' : s.rightTab,
    })),
  setEditing: (id) => set((s) => ({ editingId: id, selectedId: id ?? s.selectedId })),
  setHover: (id) => set((s) => (s.hoverId === id ? s : { hoverId: id })),
  set: (patch) => {
    if (patch.view) localStorage.setItem('ps.view', patch.view);
    if (patch.autoCompile !== undefined) localStorage.setItem('ps.autoCompile', patch.autoCompile ? '1' : '0');
    if (patch.leftOpen !== undefined) localStorage.setItem('ps.leftOpen', patch.leftOpen ? '1' : '0');
    if (patch.rightOpen !== undefined) localStorage.setItem('ps.rightOpen', patch.rightOpen ? '1' : '0');
    if (patch.syncScroll !== undefined) localStorage.setItem('ps.syncScroll', patch.syncScroll ? '1' : '0');
    set(patch);
  },
  focus: (id) => set((s) => ({ focusRequest: { id, n: (s.focusRequest?.n ?? 0) + 1 }, selectedId: id })),
}));
