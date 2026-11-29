import type { Block, Column, Element, Poster, RichDoc, RichNode, SplitElement, ImageElement } from './schema.js';

/** A place that holds a list of elements: a block, a split sub-column or a flow. */
export interface Container {
  id: string;
  kind: 'block' | 'splitcol' | 'flow';
  content: Element[];
}

export type Found =
  | { kind: 'column'; column: Column; index: number }
  | { kind: 'block'; block: Block; column: Column; index: number }
  | { kind: 'element'; element: Element; container: Container; index: number; block: Block; column: Column };

function containersOf(el: Element): Container[] {
  if (el.type === 'split') return el.columns.map((c) => ({ id: c.id, kind: 'splitcol' as const, content: c.content }));
  if (el.type === 'flow') return [{ id: el.id, kind: 'flow' as const, content: el.content }];
  return [];
}

/** Visit every element (depth first) with its container. */
export function walkElements(
  poster: Poster,
  fn: (el: Element, container: Container, index: number, block: Block, column: Column) => void | boolean,
) {
  const visit = (container: Container, block: Block, column: Column): boolean => {
    for (let i = 0; i < container.content.length; i++) {
      const el = container.content[i];
      if (fn(el, container, i, block, column) === false) return false;
      for (const c of containersOf(el)) if (!visit(c, block, column)) return false;
    }
    return true;
  };
  for (const column of poster.columns)
    for (const block of column.blocks)
      if (!visit({ id: block.id, kind: 'block', content: block.content }, block, column)) return;
}

export function findById(poster: Poster, id: string): Found | null {
  for (const column of poster.columns) {
    if (column.id === id) return { kind: 'column', column, index: poster.columns.indexOf(column) };
    const bi = column.blocks.findIndex((b) => b.id === id);
    if (bi >= 0) return { kind: 'block', block: column.blocks[bi], column, index: bi };
  }
  let found: Found | null = null;
  walkElements(poster, (element, container, index, block, column) => {
    if (element.id === id) {
      found = { kind: 'element', element, container, index, block, column };
      return false;
    }
  });
  return found;
}

/** Find any container (block, split sub-column, flow) by id. */
export function findContainer(poster: Poster, id: string): Container | null {
  for (const column of poster.columns)
    for (const block of column.blocks) if (block.id === id) return { id, kind: 'block', content: block.content };
  let res: Container | null = null;
  walkElements(poster, (el) => {
    for (const c of containersOf(el)) if (c.id === id) res = c;
    if (res) return false;
  });
  return res;
}

/** Mutating helper: remove element by id. Returns the removed element. */
export function removeElement(poster: Poster, id: string): Element | null {
  const f = findById(poster, id);
  if (!f || f.kind !== 'element') return null;
  f.container.content.splice(f.index, 1);
  return f.element;
}

/** Visit a rich node and everything inside it, including the caption of a figure node. */
export function walkRich(node: RichNode | undefined, fn: (n: RichNode) => void) {
  if (!node) return;
  fn(node);
  node.content?.forEach((c) => walkRich(c, fn));
  if (node.type === 'figure' && node.attrs?.caption) walkRich(node.attrs.caption, fn);
}

/** Every asset the poster uses (background, logos, images, figures in text): what goes into its PDF. */
export function usedAssets(poster: Poster): string[] {
  const set = new Set<string>();
  if (poster.theme.background.type === 'image' && poster.theme.background.asset) set.add(poster.theme.background.asset);
  for (const l of [...(poster.meta.logos?.left ?? []), ...(poster.meta.logos?.right ?? [])]) if (l.asset) set.add(l.asset);
  walkElements(poster, (el) => {
    if (el.type === 'image' && el.asset) set.add(el.asset);
    if (el.type === 'text')
      walkRich(el.doc, (n) => {
        if (n.type === 'figure' && n.attrs?.asset) set.add(n.attrs.asset);
      });
  });
  return [...set];
}

/** The rich content an element holds: a text element's document, an image's caption. */
export function elementRich(el: Element): RichNode | undefined {
  return el.type === 'text' ? el.doc : el.type === 'image' ? el.caption : undefined;
}

/**
 * A caption is a doc with one paragraph of inline content. This turns a plain-text caption (the format
 * before schema 2) into one: `$…$` becomes inline math, as escapeWithMath kept it.
 */
export function captionDoc(text: string): RichDoc {
  const content: RichNode[] = text
    .trim()
    .replace(/\s*\n\s*/g, ' ')
    .split(/(\$[^$]+\$)/g)
    .filter(Boolean)
    .map((p) => (p.startsWith('$') && p.endsWith('$') && p.length > 2 ? { type: 'inlineMath', attrs: { latex: p.slice(1, -1) } } : { type: 'text', text: p }));
  return { type: 'doc', content: [{ type: 'paragraph', ...(content.length ? { content } : {}) }] };
}

/** The inline nodes of a caption (paragraphs, if a paste made several, joined by a space). */
export function captionInline(doc: RichNode | null | undefined): RichNode[] {
  const out: RichNode[] = [];
  for (const p of doc?.content ?? []) {
    if (out.length && p.content?.length) out.push({ type: 'text', text: ' ' });
    out.push(...(p.content ?? []));
  }
  return out;
}

/** Whether a caption has anything to print (LaTeX writes \captionof, and numbers it, only then). */
export function hasCaption(doc: RichNode | null | undefined): boolean {
  return captionInline(doc).some((n) => n.type !== 'text' || !!n.text?.trim());
}

/** All citation keys used in the poster, in order of first appearance. */
export function collectCitations(poster: Poster): string[] {
  const keys: string[] = [];
  const add = (k: string) => {
    if (k && !keys.includes(k)) keys.push(k);
  };
  const scanRaw = (latex: string) => {
    for (const m of latex.matchAll(/\\cite[pt]?\*?(?:\[[^\]]*\])*\{([^}]*)\}/g)) m[1].split(',').forEach((k) => add(k.trim()));
  };
  walkElements(poster, (el) => {
    walkRich(elementRich(el), (n) => {
      if (n.type === 'citation') (n.attrs?.keys ?? []).forEach(add);
      if (n.type === 'rawInline') scanRaw(n.attrs?.latex ?? '');
    });
    if (el.type === 'raw') scanRaw(el.latex);
  });
  return keys;
}

export function richPlainText(node: RichNode | undefined): string {
  let s = '';
  walkRich(node, (n) => {
    if (n.type === 'text') s += n.text ?? '';
    else if (n.type === 'inlineMath') s += n.attrs?.latex ?? '';
    else if (n.type === 'paragraph' || n.type === 'listItem') s += ' ';
  });
  return s.replace(/\s+/g, ' ').trim();
}

export function elementLabel(el: Element): string {
  switch (el.type) {
    case 'text': {
      const t = richPlainText(el.doc);
      return t ? (t.length > 40 ? t.slice(0, 40) + '…' : t) : 'Empty text';
    }
    case 'equation':
      return 'Equation';
    case 'image':
      return el.asset ? el.asset : 'Image (empty)';
    case 'split':
      return `Side by side (${el.columns.length})`;
    case 'flow':
      return `${el.count}-column flow`;
    case 'spacer':
      return `Space ${el.height > 0 ? '+' : ''}${el.height} em`;
    case 'references':
      return 'References list';
    case 'raw':
      return el.note || 'Raw LaTeX';
  }
}

export interface AssetDims {
  width: number;
  height: number;
}

/** If every split sub-column contains exactly one image, return ratios that make all images equally tall. */
export function matchedRatios(split: SplitElement, dims: Record<string, AssetDims | undefined>): number[] | null {
  if (!split.matchHeights) return null;
  const aspects: number[] = [];
  for (const col of split.columns) {
    const vis = col.content.filter((e) => !e.hidden);
    if (vis.length !== 1 || vis[0].type !== 'image') return null;
    const d = dims[(vis[0] as ImageElement).asset];
    if (!d || !d.width || !d.height) return null;
    aspects.push(d.width / d.height);
  }
  const sum = aspects.reduce((a, b) => a + b, 0);
  return aspects.map((a) => a / sum);
}

export function normalizeRatios(ratios: number[]): number[] {
  const s = ratios.reduce((a, b) => a + b, 0) || 1;
  return ratios.map((r) => r / s);
}

/**
 * Number of each captioned image, as LaTeX numbers its \captionof{figure} calls: the order in which
 * server/src/latex/serialize.ts writes them (columns, visible blocks, visible elements; a split with matched
 * heights keeps only the first visible image of each cell; captioned figures inside text count too).
 */
export function figureNumbers(p: Poster, dims: Record<string, AssetDims | undefined>): Map<string, number> {
  const map = new Map<string, number>();
  let n = 0;
  const visit = (els: Element[]) => {
    for (const el of els) {
      if (el.hidden) continue;
      if (el.type === 'image' && el.asset && hasCaption(el.caption)) map.set(el.id, ++n);
      else if (el.type === 'split')
        for (const c of el.columns) {
          const img = c.content.find((x) => !x.hidden && x.type === 'image');
          visit(matchedRatios(el, dims) ? (img ? [img] : []) : c.content);
        }
      else if (el.type === 'flow') visit(el.content);
      else if (el.type === 'text')
        walkRich(el.doc, (node) => {
          if (node.type === 'figure' && node.attrs?.asset && hasCaption(node.attrs?.caption)) n++;
        });
    }
  };
  for (const col of p.columns) for (const b of col.blocks) if (!b.hidden) visit(b.content);
  return map;
}
