/** Pure document operations. They mutate a draft copy of the poster (see doc.ts `apply`). */
import {
  findById,
  findContainer,
  newBlock,
  newId,
  walkElements,
  type Block,
  type Element,
  type Poster,
  type SplitElement,
} from '@ps/shared';

function reIdElement(el: Element) {
  el.id = newId();
  if (el.type === 'split')
    el.columns.forEach((col) => {
      col.id = newId('c');
      col.content.forEach(reIdElement);
    });
  if (el.type === 'flow') el.content.forEach(reIdElement);
}

export function cloneWithNewIds<T extends Element | Block>(x: T): T {
  const c = structuredClone(x);
  if ('variant' in c && 'title' in c) {
    c.id = newId('b');
    c.content.forEach(reIdElement);
  } else reIdElement(c as Element);
  return c;
}

/** Is `id` the element `ancestorId` or nested inside it? */
export function isInside(poster: Poster, id: string, ancestorId: string): boolean {
  if (id === ancestorId) return true;
  const anc = findById(poster, ancestorId);
  if (!anc || anc.kind !== 'element') return false;
  let inside = false;
  const visit = (el: Element) => {
    if (el.id === id) inside = true;
    if (el.type === 'split') el.columns.forEach((c) => (c.id === id ? (inside = true) : c.content.forEach(visit)));
    if (el.type === 'flow') el.content.forEach(visit);
  };
  visit(anc.element);
  return inside;
}

export function insertElement(poster: Poster, containerId: string, index: number, el: Element) {
  const c = findContainer(poster, containerId);
  if (!c) throw new Error('Container not found');
  c.content.splice(Math.max(0, Math.min(index, c.content.length)), 0, el);
}

/** Find the split element that owns a split sub-column id. */
function splitOfColumn(poster: Poster, colId: string): SplitElement | null {
  let res: SplitElement | null = null;
  walkElements(poster, (el) => {
    if (el.type === 'split' && el.columns.some((c) => c.id === colId)) res = el;
    if (res) return false;
  });
  return res;
}

/** After content left a split sub-column: drop empty sub-columns and unwrap single-column splits. */
export function tidySplit(poster: Poster, colId: string) {
  const split = splitOfColumn(poster, colId);
  if (!split) return;
  const col = split.columns.find((c) => c.id === colId);
  if (col && col.content.length === 0 && split.columns.length > 1) {
    const removed = col.ratio;
    split.columns = split.columns.filter((c) => c.id !== colId);
    split.columns.forEach((c) => (c.ratio += removed / split.columns.length));
  }
  if (split.columns.length === 1) {
    const f = findById(poster, split.id);
    if (f && f.kind === 'element') f.container.content.splice(f.index, 1, ...split.columns[0].content);
  } else if (split.columns.every((c) => c.content.length === 0)) {
    const f = findById(poster, split.id);
    if (f && f.kind === 'element') f.container.content.splice(f.index, 1);
  }
}

export function detachElement(poster: Poster, id: string): Element | null {
  const f = findById(poster, id);
  if (!f || f.kind !== 'element') return null;
  f.container.content.splice(f.index, 1);
  if (f.container.kind === 'splitcol') tidySplit(poster, f.container.id);
  return f.element;
}

export function deleteElement(poster: Poster, id: string) {
  detachElement(poster, id);
}

export function moveElement(poster: Poster, id: string, containerId: string, index: number) {
  const f = findById(poster, id);
  if (!f || f.kind !== 'element') return;
  if (isInside(poster, containerId, id)) return; // can't drop into itself
  // adjust index if moving within the same container downward
  let idx = index;
  if (f.container.id === containerId && f.index < index) idx--;
  f.container.content.splice(f.index, 1);
  const target = findContainer(poster, containerId);
  if (!target) {
    f.container.content.splice(f.index, 0, f.element); // restore
    return;
  }
  target.content.splice(Math.max(0, Math.min(idx, target.content.length)), 0, f.element);
  if (f.container.kind === 'splitcol' && f.container.id !== containerId) tidySplit(poster, f.container.id);
}

/**
 * Place `el` beside the element `targetId` (side-by-side drop). If the target already lives in a
 * split, a new sub-column is added next to it; otherwise the target is wrapped in a new split.
 */
export function placeBeside(poster: Poster, el: Element, targetId: string, side: 'left' | 'right') {
  const t = findById(poster, targetId);
  if (!t || t.kind !== 'element') return;
  const imgPair = el.type === 'image' && t.element.type === 'image';
  if (t.container.kind === 'splitcol' && t.container.content.length === 1) {
    const split = splitOfColumn(poster, t.container.id)!;
    const ci = split.columns.findIndex((c) => c.id === t.container.id);
    const share = 1 / (split.columns.length + 1);
    split.columns.forEach((c) => (c.ratio *= 1 - share));
    split.columns.splice(side === 'left' ? ci : ci + 1, 0, { id: newId('c'), ratio: share, content: [el] });
    return;
  }
  const textish = (x: Element) => x.type === 'text' || x.type === 'equation';
  // Suggested ratio: text gets more room than an image beside it.
  let ratioNew = 0.5;
  if (!imgPair) ratioNew = textish(el) ? 0.6 : textish(t.element) ? 0.4 : 0.5;
  const newCol = { id: newId('c'), ratio: ratioNew, content: [el] };
  const oldCol = { id: newId('c'), ratio: 1 - ratioNew, content: [t.element] };
  const split: SplitElement = {
    id: newId(),
    type: 'split',
    valign: imgPair ? 'top' : 'center',
    matchHeights: true,
    columns: side === 'left' ? [newCol, oldCol] : [oldCol, newCol],
  };
  if (el.type === 'image') el.widthPct = 100;
  if (t.element.type === 'image') t.element.widthPct = 100;
  t.container.content.splice(t.index, 1, split);
}

export function duplicate(poster: Poster, id: string): string | null {
  const f = findById(poster, id);
  if (!f) return null;
  if (f.kind === 'element') {
    const c = cloneWithNewIds(f.element);
    f.container.content.splice(f.index + 1, 0, c);
    return c.id;
  }
  if (f.kind === 'block') {
    const c = cloneWithNewIds(f.block);
    f.column.blocks.splice(f.index + 1, 0, c);
    return c.id;
  }
  return null;
}

export function moveBlock(poster: Poster, blockId: string, columnId: string, index: number) {
  const f = findById(poster, blockId);
  if (!f || f.kind !== 'block') return;
  const col = poster.columns.find((c) => c.id === columnId);
  if (!col) return;
  let idx = index;
  if (f.column.id === columnId && f.index < index) idx--;
  f.column.blocks.splice(f.index, 1);
  col.blocks.splice(Math.max(0, Math.min(idx, col.blocks.length)), 0, f.block);
}

export function deleteBlock(poster: Poster, blockId: string) {
  const f = findById(poster, blockId);
  if (f && f.kind === 'block') f.column.blocks.splice(f.index, 1);
}

export function addBlock(poster: Poster, columnId: string, index: number, block = newBlock()): string {
  const col = poster.columns.find((c) => c.id === columnId);
  if (!col) return '';
  col.blocks.splice(index, 0, block);
  return block.id;
}

export function addColumn(poster: Poster, index: number): string {
  const n = poster.columns.length + 1;
  poster.columns.forEach((c) => (c.width *= (n - 1) / n));
  const col = { id: newId('col'), width: 1 / n, blocks: [newBlock()] };
  poster.columns.splice(index, 0, col);
  return col.id;
}

/** Remove a column; its blocks go to the neighbouring column so nothing is lost. */
export function removeColumn(poster: Poster, columnId: string) {
  const i = poster.columns.findIndex((c) => c.id === columnId);
  if (i < 0 || poster.columns.length <= 1) return;
  const [col] = poster.columns.splice(i, 1);
  const neighbour = poster.columns[Math.max(0, i - 1)];
  neighbour.blocks.push(...col.blocks);
  neighbour.width += col.width;
}

/** Move an element one step up/down within its container. */
export function nudge(poster: Poster, id: string, dir: -1 | 1) {
  const f = findById(poster, id);
  if (!f) return;
  if (f.kind === 'element') {
    const j = f.index + dir;
    if (j < 0 || j >= f.container.content.length) return;
    const arr = f.container.content;
    [arr[f.index], arr[j]] = [arr[j], arr[f.index]];
  } else if (f.kind === 'block') {
    const j = f.index + dir;
    const arr = f.column.blocks;
    if (j >= 0 && j < arr.length) [arr[f.index], arr[j]] = [arr[j], arr[f.index]];
    else {
      // move to neighbouring column
      const ci = poster.columns.indexOf(f.column) + dir;
      if (ci < 0 || ci >= poster.columns.length) return;
      arr.splice(f.index, 1);
      const target = poster.columns[ci].blocks;
      if (dir > 0) target.unshift(f.block);
      else target.push(f.block);
    }
  }
}

/** Split a text element's paragraphs/lists at a top-level node index into two text elements. */
export function splitText(poster: Poster, id: string, at: number): string | null {
  const f = findById(poster, id);
  if (!f || f.kind !== 'element' || f.element.type !== 'text') return null;
  const nodes = f.element.doc.content ?? [];
  if (at <= 0 || at >= nodes.length) return null;
  const second: Element = { ...structuredClone(f.element), id: newId(), doc: { type: 'doc', content: nodes.slice(at) } };
  f.element.doc = { type: 'doc', content: nodes.slice(0, at) };
  f.container.content.splice(f.index + 1, 0, second);
  return second.id;
}
