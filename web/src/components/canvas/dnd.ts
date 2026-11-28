/**
 * Drag & drop on the poster. Content flows in columns, so a drop is always "between" things
 * (blue line) or "beside" an element (blue side bar → side-by-side group). Nothing is ever
 * positioned freely, which keeps layouts gap-free.
 */
import { findById, type Poster } from '@ps/shared';
import { isInside } from '../../store/ops';
import type { DropIndicator } from '../../store/ui';

export const MIME_NODE = 'application/x-ps-node';
export const MIME_ASSET = 'application/x-ps-asset';

export type DragPayload = { kind: 'element' | 'block'; id: string } | { kind: 'asset'; name: string } | { kind: 'files' };

/** Last drag payload (dataTransfer contents can't be read during dragover). */
export let currentDrag: DragPayload | null = null;
export function setCurrentDrag(d: DragPayload | null) {
  currentDrag = d;
}

export type DropAction =
  | { type: 'into'; containerId: string; index: number }
  | { type: 'beside'; targetId: string; side: 'left' | 'right' }
  | { type: 'block'; columnId: string; index: number };

export interface DropResult {
  action: DropAction;
  indicator: DropIndicator;
}

function el(n: Element | null | undefined): HTMLElement | null {
  return n instanceof HTMLElement ? n : null;
}

/** Children of a container that are element nodes (direct, in order). */
function elementChildren(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('[data-el-id]')].filter((n) => n.dataset.parent === container.dataset.containerId);
}

function lineBetween(container: HTMLElement, kids: HTMLElement[], index: number): DropIndicator {
  const cr = container.getBoundingClientRect();
  let y: number;
  if (!kids.length) y = cr.top + cr.height / 2;
  else if (index <= 0) y = kids[0].getBoundingClientRect().top - 3;
  else if (index >= kids.length) y = kids[kids.length - 1].getBoundingClientRect().bottom + 3;
  else y = (kids[index - 1].getBoundingClientRect().bottom + kids[index].getBoundingClientRect().top) / 2;
  return { kind: 'line', x: cr.left + 4, y: y - 2, w: cr.width - 8, h: 4 };
}

function indexByY(kids: HTMLElement[], y: number) {
  for (let i = 0; i < kids.length; i++) {
    const r = kids[i].getBoundingClientRect();
    if (y < r.top + r.height / 2) return i;
  }
  return kids.length;
}

export function computeDrop(poster: Poster, x: number, y: number, drag: DragPayload): DropResult | null {
  const stack = document.elementsFromPoint(x, y).map(el).filter(Boolean) as HTMLElement[];

  if (drag.kind === 'block') {
    const col = stack.find((n) => n.dataset.columnId);
    if (!col) return null;
    const inner = col.querySelector<HTMLElement>('[data-col-inner]')!;
    const blocks = [...inner.querySelectorAll<HTMLElement>(':scope > [data-block-id]')];
    const index = indexByY(blocks, y);
    const cr = inner.getBoundingClientRect();
    let ly = cr.top;
    if (blocks.length) ly = index >= blocks.length ? blocks[blocks.length - 1].getBoundingClientRect().bottom + 4 : blocks[index].getBoundingClientRect().top - 4;
    return { action: { type: 'block', columnId: col.dataset.columnId!, index }, indicator: { kind: 'line', x: cr.left, y: ly - 3, w: cr.width, h: 6 } };
  }

  const dragId = drag.kind === 'element' ? drag.id : null;
  const blocked = (id: string) => !!dragId && isInside(poster, id, dragId);

  // innermost element under the pointer that isn't the dragged one (or inside it)
  const target = stack.find((n) => n.dataset.elId && !blocked(n.dataset.elId));
  if (target) {
    const r = target.getBoundingClientRect();
    const relX = (x - r.left) / r.width;
    const tid = target.dataset.elId!;
    const ttype = target.dataset.elType;
    const canSide = r.width > 140 && ttype !== 'flow' && ttype !== 'references' && ttype !== 'spacer';
    if (canSide && (relX < 0.18 || relX > 0.82)) {
      const side = relX < 0.18 ? 'left' : 'right';
      return {
        action: { type: 'beside', targetId: tid, side },
        indicator: { kind: 'side', x: side === 'left' ? r.left - 3 : r.right - 5, y: r.top, w: 8, h: r.height, label: 'Side by side' },
      };
    }
    const containerId = target.dataset.parent!;
    const container = document.querySelector<HTMLElement>(`[data-container-id="${containerId}"]`);
    const f = findById(poster, tid);
    if (!container || !f || f.kind !== 'element') return null;
    const index = y < r.top + r.height / 2 ? f.index : f.index + 1;
    return { action: { type: 'into', containerId, index }, indicator: lineBetween(container, elementChildren(container), index) };
  }

  const container = stack.find((n) => n.dataset.containerId && !blocked(n.dataset.containerId));
  if (container) {
    const kids = elementChildren(container);
    const index = indexByY(kids, y);
    return { action: { type: 'into', containerId: container.dataset.containerId!, index }, indicator: lineBetween(container, kids, index) };
  }

  // Over a block title: append to that block
  const block = stack.find((n) => n.dataset.blockId);
  if (block) {
    const container = block.querySelector<HTMLElement>(`[data-container-id="${block.dataset.blockId}"]`);
    if (container) {
      const kids = elementChildren(container);
      return { action: { type: 'into', containerId: block.dataset.blockId!, index: 0 }, indicator: lineBetween(container, kids, 0) };
    }
  }
  return null;
}
