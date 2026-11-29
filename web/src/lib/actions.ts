/** User-level actions shared by menus, toolbars, shortcuts and drag & drop. */
import { toast } from 'sonner';
import {
  findById,
  newBlock,
  newElement,
  type Block,
  type Element,
  type ElementType,
  type Poster,
} from '@ps/shared';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';
import { useDialogs } from '../store/dialogs';
import * as ops from '../store/ops';
import { api, type AssetInfo } from '../api';
import { bibWritten } from './bib';

export const TYPE_LABEL: Record<ElementType, string> = {
  text: 'Text',
  equation: 'Equation',
  image: 'Image',
  split: 'Side by side',
  flow: 'Column flow',
  spacer: 'Spacer',
  references: 'References',
  raw: 'Raw LaTeX',
};

export function setElementProp(p: Poster, id: string, patch: Partial<Element>) {
  const f = findById(p, id);
  if (f?.kind === 'element') Object.assign(f.element, patch);
}
export function setBlockProp(p: Poster, id: string, patch: Partial<Block>) {
  const f = findById(p, id);
  if (f?.kind === 'block') Object.assign(f.block, patch);
}

export interface InsertTarget {
  containerId: string;
  index: number;
}

/** Where new content goes when nothing more specific is given: after the selection. */
export function defaultTarget(): InsertTarget | null {
  const { poster } = useDoc.getState();
  if (!poster) return null;
  const sel = useUI.getState().selectedId;
  const f = sel ? findById(poster, sel) : null;
  if (f?.kind === 'element') return { containerId: f.container.id, index: f.index + 1 };
  if (f?.kind === 'block') return { containerId: f.block.id, index: f.block.content.length };
  const col = f?.kind === 'column' ? f.column : poster.columns[0];
  const block = col?.blocks[col.blocks.length - 1];
  return block ? { containerId: block.id, index: block.content.length } : null;
}

export function insertElement(type: ElementType, target = defaultTarget(), extra: Partial<Element> = {}) {
  if (!target) {
    toast.error('Add a section (block) first');
    return;
  }
  const el = newElement(type, extra);
  useDoc.getState().apply(`Add ${TYPE_LABEL[type].toLowerCase()}`, (p) => ops.insertElement(p, target.containerId, target.index, el));
  const ui = useUI.getState();
  ui.select(el.id);
  if (type === 'text') ui.setEditing(el.id);
  if (type === 'image' && !(el as any).asset)
    useDialogs.getState().set({
      asset: { onPick: (asset) => useDoc.getState().apply('Choose image', (p) => setElementProp(p, el.id, { asset })) },
    });
  if (type === 'equation')
    useDialogs.getState().set({
      math: {
        latex: (el as any).latex,
        display: true,
        numbered: false,
        onSave: (latex, numbered) => useDoc.getState().apply('Edit equation', (p) => setElementProp(p, el.id, { latex, numbered: !!numbered })),
      },
    });
  return el.id;
}

export function insertBlock() {
  const { poster } = useDoc.getState();
  if (!poster) return;
  const sel = useUI.getState().selectedId;
  const f = sel ? findById(poster, sel) : null;
  let colId = poster.columns[0]?.id;
  let index = poster.columns[0]?.blocks.length ?? 0;
  if (f && f.kind !== 'column') {
    colId = f.column.id;
    index = (f.kind === 'block' ? f.index : f.column.blocks.indexOf(f.block)) + 1;
  } else if (f?.kind === 'column') {
    colId = f.column.id;
    index = f.column.blocks.length;
  }
  const b = newBlock('New section');
  useDoc.getState().apply('Add section', (p) => ops.addBlock(p, colId, index, b));
  useUI.getState().select(b.id);
}

export function deleteById(id: string) {
  const { poster, apply } = useDoc.getState();
  if (!poster) return;
  const f = findById(poster, id);
  if (!f) return;
  if (f.kind === 'element') {
    apply(`Delete ${TYPE_LABEL[f.element.type].toLowerCase()}`, (p) => ops.deleteElement(p, id));
    toast(`${TYPE_LABEL[f.element.type]} deleted`, { action: { label: 'Undo', onClick: () => useDoc.getState().undo() } });
  } else if (f.kind === 'block') {
    apply('Delete section', (p) => ops.deleteBlock(p, id));
    toast(`Section "${f.block.title}" deleted`, { action: { label: 'Undo', onClick: () => useDoc.getState().undo() } });
  } else if (f.kind === 'column') {
    if (poster.columns.length <= 1) return void toast.error('A poster needs at least one column');
    apply('Remove column', (p) => ops.removeColumn(p, id));
    toast('Column removed; its sections moved to the neighbouring column', { action: { label: 'Undo', onClick: () => useDoc.getState().undo() } });
  }
  useUI.getState().select(null);
}

export function duplicateById(id: string) {
  let newIdv: string | null = null;
  useDoc.getState().apply('Duplicate', (p) => (newIdv = ops.duplicate(p, id)));
  if (newIdv) useUI.getState().select(newIdv);
}

export function nudgeById(id: string, dir: -1 | 1) {
  useDoc.getState().apply(dir < 0 ? 'Move up' : 'Move down', (p) => ops.nudge(p, id, dir));
}

const assetsKey = (list: AssetInfo[]) => list.map((a) => `${a.name}:${a.size}:${a.mtime}`).join('\n');

export async function refreshAssets() {
  const slug = useDoc.getState().slug;
  if (!slug) return;
  const assets = await api.assets(slug);
  if (useDoc.getState().slug !== slug) return;
  const ui = useUI.getState();
  // Unchanged files: keep the list and its version, so images are not reloaded for nothing.
  if (ui.assetsLoaded && assetsKey(ui.assets) === assetsKey(assets)) return;
  ui.set({ assets, assetsVersion: Date.now(), assetsLoaded: true });
}

export async function refreshBib() {
  const slug = useDoc.getState().slug;
  if (!slug) return;
  await bibWritten();
  const { text, entries } = await api.bib(slug);
  if (useDoc.getState().slug !== slug) return;
  useUI.getState().set({ bib: entries, bibText: text, bibLoaded: true });
}

/** Replace refs.bib as one undoable step (Ctrl+Z restores the previous references). Resolves true once on disk. */
export async function changeBib(label: string, text: string): Promise<boolean> {
  useDoc.getState().apply(label, () => {}, { bib: text });
  await bibWritten();
  return useUI.getState().bibText === text;
}

export async function uploadFiles(files: File[]): Promise<string[]> {
  const slug = useDoc.getState().slug;
  if (!slug || !files.length) return [];
  const id = toast.loading(`Uploading ${files.length} file${files.length > 1 ? 's' : ''}…`);
  try {
    const res = await api.upload(slug, files);
    await refreshAssets();
    toast.success(`Added ${res.map((r) => r.name).join(', ')}`, { id });
    return res.map((r) => r.name);
  } catch (e) {
    toast.error(`Upload failed: ${(e as Error).message}`, { id });
    return [];
  }
}

export async function replaceAssetFile(name: string, file: File): Promise<boolean> {
  const slug = useDoc.getState().slug;
  if (!slug) return false;
  const id = toast.loading(`Replacing ${name}…`);
  try {
    await api.replaceAsset(slug, name, file);
    await refreshAssets();
    toast.success(`Replaced ${name}`, { id });
    return true;
  } catch (e) {
    toast.error(`Replace failed: ${(e as Error).message}`, { id });
    return false;
  }
}

export async function deleteAssetFile(name: string): Promise<boolean> {
  const slug = useDoc.getState().slug;
  if (!slug) return false;
  try {
    await api.deleteAsset(slug, name);
    await refreshAssets();
    toast.success(`Deleted ${name}`);
    return true;
  } catch (e) {
    toast.error(`Delete failed: ${(e as Error).message}`);
    return false;
  }
}

/** Insert one image element per asset at a target (or after the selection). */
export function insertImages(names: string[], target = defaultTarget()) {
  if (!target || !names.length) return;
  const els = names.map((asset) => newElement('image', { asset }));
  useDoc.getState().apply(names.length > 1 ? 'Add images' : 'Add image', (p) => {
    els.forEach((el, i) => ops.insertElement(p, target.containerId, target.index + i, el));
  });
  useUI.getState().select(els[0].id);
}

/** Image is placed beside an element (creates or extends a side-by-side group). */
export function placeImageBeside(name: string, targetId: string, side: 'left' | 'right') {
  const el = newElement('image', { asset: name });
  useDoc.getState().apply('Place side by side', (p) => ops.placeBeside(p, el, targetId, side));
  useUI.getState().select(el.id);
}

export function moveBeside(id: string, targetId: string, side: 'left' | 'right') {
  useDoc.getState().apply('Place side by side', (p) => {
    if (ops.isInside(p, targetId, id)) return;
    const el = ops.detachElement(p, id);
    if (el) ops.placeBeside(p, el, targetId, side);
  });
}

export function saveVersion() {
  const slug = useDoc.getState().slug;
  if (!slug) return;
  useDialogs.getState().set({
    prompt: {
      title: 'Save a version',
      label: 'Name this version (optional)',
      value: '',
      onSave: async (label) => {
        try {
          const { saveNow } = await import('./session');
          await saveNow();
          await api.snapshot(slug, label);
          toast.success('Version saved. Restore it from File › Versions.');
        } catch (e) {
          toast.error((e as Error).message);
        }
      },
    },
  });
}
