import { create } from 'zustand';
import type { Editor } from '@tiptap/core';

export interface MathRequest {
  latex: string;
  display: boolean;
  numbered?: boolean;
  title?: string;
  onSave: (latex: string, numbered?: boolean) => void;
  onRemove?: () => void;
}
export interface CiteRequest {
  keys: string[];
  onSave: (keys: string[]) => void;
  onRemove?: () => void;
}
export interface AssetRequest {
  current?: string;
  onPick: (name: string) => void;
}
export interface ConfirmRequest {
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  onConfirm: () => void;
}
export interface PromptRequest {
  title: string;
  label: string;
  value: string;
  multiline?: boolean;
  mono?: boolean;
  onSave: (v: string) => void;
}

interface Dialogs {
  math: MathRequest | null;
  cite: CiteRequest | null;
  asset: AssetRequest | null;
  confirm: ConfirmRequest | null;
  prompt: PromptRequest | null;
  texSource: boolean;
  newPoster: boolean;
  importOpen: boolean;
  versions: boolean;
  findOpen: boolean;
  setupOpen: boolean;
  exportOptions: boolean;
  saveTemplateOpen: boolean;
  trashOpen: boolean;
  activeEditor: Editor | null;
  set: (p: Partial<Dialogs>) => void;
}

export const useDialogs = create<Dialogs>((set) => ({
  math: null,
  cite: null,
  asset: null,
  confirm: null,
  prompt: null,
  texSource: false,
  newPoster: false,
  importOpen: false,
  versions: false,
  findOpen: false,
  setupOpen: false,
  exportOptions: false,
  saveTemplateOpen: false,
  trashOpen: false,
  activeEditor: null,
  set: (p) => set(p),
}));
