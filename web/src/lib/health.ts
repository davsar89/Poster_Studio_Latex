/** Layout health: checks with one-click fixes so posters stay gap-free and readable. */
import { collectCitations, findById, walkElements, walkRich, type Poster } from '@ps/shared';
import type { AssetInfo, CompileStatus } from '../api';
import type { ColumnHealth } from '../store/ui';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';
import * as ops from '../store/ops';
import { fontSizePt, PX_PER_CM } from './poster';
import { currentFingerprint } from './hash';

export type Severity = 'error' | 'warning' | 'info';
export interface Issue {
  id: string;
  severity: Severity;
  title: string;
  detail?: string;
  targetId?: string;
  fixes?: { label: string; run: () => void }[];
}

const GAP_THRESHOLD = 0.05; // empty space > 5 % of a column
const short = (s: string) => (s.length > 26 ? s.slice(0, 24).trimEnd() + '…' : s);

export function columnIssues(poster: Poster, health: ColumnHealth[], compiled?: CompileStatus): Issue[] {
  const issues: Issue[] = [];
  const pdfCols = compiled?.columns ?? [];
  // Prefer the compiled measurement when the PDF matches the current revision.
  const fp = currentFingerprint();
  const current = !!fp && compiled?.pdfRevision === fp;
  poster.columns.forEach((col, i) => {
    const h = health.find((x) => x.id === col.id);
    const pdf = pdfCols.find((c) => c.column === i + 1);
    const natural = current && pdf ? pdf.naturalPt / 28.4528 : h?.naturalCm;
    const avail = current && pdf ? pdf.availablePt / 28.4528 : h?.availableCm;
    if (natural === undefined || avail === undefined) return;
    const src = current && pdf ? 'in the PDF' : 'in the preview';
    const diff = natural - avail;
    if (diff > 0.2) {
      issues.push({
        id: `overflow-${col.id}`,
        severity: 'error',
        title: `Column ${i + 1} overflows by ${diff.toFixed(1)} cm`,
        detail: `Content is cut off at the bottom ${src}.`,
        targetId: col.id,
        fixes: [
          { label: 'Shrink images to fit', run: () => autoFitColumn(col.id, -diff) },
          ...(i < poster.columns.length - 1 && col.blocks.length > 1
            ? [{ label: `Move "${short(col.blocks[col.blocks.length - 1].title)}" to column ${i + 2}`, run: () => moveLastBlock(col.id, poster.columns[i + 1].id) }]
            : []),
        ],
      });
    } else if (-diff > avail * GAP_THRESHOLD) {
      issues.push({
        id: `gap-${col.id}`,
        severity: 'warning',
        title: `Column ${i + 1} has ${(-diff).toFixed(1)} cm of free space`,
        detail:
          poster.theme.columnBottoms === 'distribute'
            ? 'The space is spread between sections; enlarging figures usually looks better.'
            : 'There is an empty area at the bottom of the column.',
        targetId: col.id,
        fixes: [{ label: 'Enlarge images to fill', run: () => autoFitColumn(col.id, -diff) }],
      });
    }
  });
  // Balance: suggest moving a block if heights differ a lot and that helps
  const nat = poster.columns.map((c) => health.find((h) => h.id === c.id)?.naturalCm ?? 0);
  for (let i = 0; i < poster.columns.length - 1; i++) {
    const a = poster.columns[i];
    const last = a.blocks[a.blocks.length - 1];
    if (!last || a.blocks.length < 2) continue;
    const el = document.querySelector<HTMLElement>(`[data-block-id="${last.id}"]`);
    if (!el) continue;
    const bh = el.offsetHeight / PX_PER_CM;
    const before = Math.abs(nat[i] - nat[i + 1]);
    const after = Math.abs(nat[i] - bh - (nat[i + 1] + bh));
    const avail = health[0]?.availableCm ?? 1;
    if (nat[i] > avail && nat[i + 1] + bh < avail && after < before)
      issues.push({
        id: `balance-${a.id}`,
        severity: 'info',
        title: `Balance columns ${i + 1} and ${i + 2}`,
        detail: `Moving "${short(last.title)}" would even out the column heights.`,
        targetId: last.id,
        fixes: [{ label: 'Move section', run: () => moveLastBlock(a.id, poster.columns[i + 1].id) }],
      });
  }
  return issues;
}

export function contentIssues(poster: Poster, assets: Map<string, AssetInfo>, bibKeys: Set<string>): Issue[] {
  const issues: Issue[] = [];
  const body = fontSizePt(poster.theme, poster.theme.bodySize);
  if (body < 20)
    issues.push({
      id: 'small-body',
      severity: 'warning',
      title: `Body text is ${body.toFixed(1)} pt`,
      detail: 'Posters are read from 1–2 m away; 24 pt or more is recommended. Increase "Text scale" in Theme.',
    });
  walkElements(poster, (el) => {
    if (el.type === 'image') {
      if (!el.asset) {
        issues.push({ id: `empty-${el.id}`, severity: 'warning', title: 'Image without a picture', targetId: el.id });
        return;
      }
      const a = assets.get(el.asset);
      if (!a) {
        issues.push({ id: `missing-${el.id}`, severity: 'error', title: `Image file "${el.asset}" is missing`, targetId: el.id });
        return;
      }
      if (a.kind === 'raster' && a.width) {
        const node = document.querySelector<HTMLElement>(`[data-img-for="${el.id}"]`);
        const cm = node ? node.offsetWidth / PX_PER_CM : 0;
        const dpi = cm ? a.width / (cm / 2.54) : 999;
        if (dpi < 120)
          issues.push({
            id: `dpi-${el.id}`,
            severity: 'warning',
            title: `Low resolution: ${el.asset} (${Math.round(dpi)} dpi)`,
            detail: `Printed ${cm.toFixed(0)} cm wide. Use a larger image (≥150 dpi) or make it smaller.`,
            targetId: el.id,
          });
      }
    }
    if (el.type === 'raw' && !poster.latex.trusted)
      issues.push({
        id: `untrusted-${el.id}`,
        severity: 'warning',
        title: 'Raw LaTeX is disabled until you trust this imported poster',
        detail: 'Review it, then enable "Compile raw LaTeX" in the Advanced tab.',
        targetId: el.id,
      });
  });
  const cited = collectCitations(poster);
  const missing = cited.filter((k) => !bibKeys.has(k));
  if (missing.length && bibKeys.size)
    issues.push({ id: 'cite-missing', severity: 'warning', title: `${missing.length} citation${missing.length > 1 ? 's' : ''} not in refs.bib`, detail: missing.join(', ') });
  let hasRefs = false;
  walkElements(poster, (el) => {
    if (el.type === 'references') hasRefs = true;
  });
  if (cited.length && !hasRefs)
    issues.push({ id: 'no-refs', severity: 'info', title: 'You cite sources but have no References list', detail: 'Insert › References adds one.' });
  return issues;
}

/** Scale flexible images in a column so its height changes by `deltaCm` (negative = shrink). */
export function autoFitColumn(columnId: string, deltaCm: number) {
  const poster = useDoc.getState().poster!;
  const col = poster.columns.find((c) => c.id === columnId);
  if (!col) return;
  // total current height of flexible images in this column
  let imgCm = 0;
  const ids: string[] = [];
  for (const b of col.blocks)
    walkElements({ ...poster, columns: [{ ...col, blocks: [b] }] }, (el) => {
      if (el.type === 'image' && el.flexible && el.asset) {
        const n = document.querySelector<HTMLElement>(`[data-img-for="${el.id}"]`);
        if (n) {
          imgCm += n.offsetHeight / PX_PER_CM;
          ids.push(el.id);
        }
      }
    });
  if (!ids.length || imgCm < 0.5) return;
  // Height scales linearly with width; clamp to ±15 %.
  const f = Math.max(0.85, Math.min(1.15, 1 + deltaCm / imgCm));
  useDoc.getState().apply(deltaCm < 0 ? 'Shrink images to fit' : 'Enlarge images to fill', (p) => {
    for (const id of ids) {
      const found = findById(p, id);
      if (found?.kind === 'element' && found.element.type === 'image') {
        const w = found.element.widthPct * f;
        found.element.widthPct = Math.round(Math.max(20, Math.min(found.element.widthPct > 100 ? found.element.widthPct : 100, w)));
      }
    }
  });
}

export function moveLastBlock(fromCol: string, toCol: string) {
  const poster = useDoc.getState().poster!;
  const col = poster.columns.find((c) => c.id === fromCol);
  const last = col?.blocks[col.blocks.length - 1];
  if (!last) return;
  useDoc.getState().apply('Move section to next column', (p) => ops.moveBlock(p, last.id, toCol, 0));
  useUI.getState().select(last.id);
}

export function richHasDisplay(poster: Poster) {
  let n = 0;
  walkElements(poster, (el) => el.type === 'text' && walkRich(el.doc, (x) => x.type === 'displayMath' && n++));
  return n;
}
