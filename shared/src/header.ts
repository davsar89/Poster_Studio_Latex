import { SIZE_PT, type HeaderLogo, type HeaderLogos, type SizeName, type Theme } from './schema.js';
import type { AssetDims } from './tree.js';

/** Width of one logo in cm, from its height and the shape of the image (square when the file is unknown). */
export function logoWidthCm(l: HeaderLogo, dims: Record<string, AssetDims | undefined>): number {
  const d = dims[l.asset];
  const aspect = d && d.width && d.height ? d.width / d.height : 1;
  return l.heightCm * aspect;
}

export function logoRowWidthCm(row: HeaderLogo[], gapCm: number, dims: Record<string, AssetDims | undefined>): number {
  const shown = row.filter((l) => l.asset);
  return shown.reduce((a, l) => a + logoWidthCm(l, dims), 0) + gapCm * Math.max(0, shown.length - 1);
}

/** Width of each empty side column of the header (a fraction of the page width): 2 %, or wider so the title never runs under the logos. */
export function headerSideFrac(t: Theme, logos: HeaderLogos | undefined, dims: Record<string, AssetDims | undefined>): number {
  const base = 0.02;
  if (!logos) return base;
  const need = Math.max(logoRowWidthCm(logos.left, logos.gapCm, dims), logoRowWidthCm(logos.right, logos.gapCm, dims));
  if (need <= 0) return base;
  return Math.min(0.3, Math.max(base, (logos.marginCm + need + logos.gapCm) / t.size.widthCm));
}

/**
 * Vertical layout of the poster page: the one description used by the LaTeX poster
 * (server/src/latex/theme.ts) and by the canvas (web/src/components/canvas/PosterView.tsx), so both put
 * every header baseline and the columns at the same height.
 *
 * LaTeX follows these numbers whatever the glyphs: \lineskiplimit=-\maxdimen keeps the lines of the
 * header exactly one \baselineskip apart (tall superscripts or descenders never push them apart), the
 * first title baseline is set through \prevdepth and the header ends at a fixed depth below its last
 * baseline. The columns start headerBottomCm below the header (\PSframetop removes beamer's own skips).
 * Beamer adds two fixed amounts: the header column starts one \tiny \baselineskip below the page top
 * (the headline colour box opens with an empty line in beamer's \tiny headline font), and the footline
 * area is 4 pt taller than the footline (\beamer@calculateheadfoot), even when it is empty.
 */

/** One TeX point in cm. */
export const PT_CM = 2.54 / 72.27;
/** First title baseline, below the space above the title, in title font sizes (about the capital height). */
export const TITLE_ASCENT = 0.75;
/** Baseline pitch of a title on several lines, in title font sizes. */
export const TITLE_LEAD = 1.0;
/** End of the header below its last baseline, in font sizes of that line (about the descender depth). */
export const LAST_DEPTH = 0.25;
/** Extra space above the affiliations, in normal font sizes. */
const INSTITUTE_GAP = 0.25;
/** Space kept free below the columns, above the footline (or the page bottom). */
export const BOTTOM_SKIP_CM = 0.7;
/** Beamer's footline area: the footline plus 4 pt. */
export const FOOTLINE_EXTRA_CM = 4 * PT_CM;
/** Space above the first block's title bar, at the column top: the block's opening \vskip.25ex of the
 *  normal font (Helvetica's ex is 0.523 em) and 1 pt of the title box (measured: 0.139 cm at scale 0.9). */
export const firstBlockSkipCm = (t: Theme) => (0.25 * 0.523 * beamerFontSize(t, 'normal').sizePt + 1) * PT_CM;
/** Inset of block text from the column edges: the body box's sep of .75ex. Images and splits span the whole
 *  column (\linewidth is the column width; the box overhangs the column by its colsep). */
export const blockTextInsetCm = (t: Theme) => 0.75 * 0.523 * beamerFontSize(t, t.bodySize).sizePt * PT_CM;
/** Block title bar: one title \baselineskip per line plus this padding above and below, in title font
 *  sizes (measured: 2.145 cm for one line of \Large at scale 0.9, 1.44 cm more per line). */
export const BLOCK_TITLE_PAD = 0.318;

export interface HeaderLine {
  key: 'title' | 'authors' | 'institute' | 'contact';
  sizePt: number;
  /** Baseline pitch (\baselineskip) of the line's paragraph. */
  leadPt: number;
  /** First baseline, below the last baseline of the line above (for the title: below the column top). */
  firstBaselineCm: number;
}

/** beamerposter's \fontsize{size}{skip} for a size command at the poster's scale, rounded as it rounds. */
export function beamerFontSize(t: Theme, s: SizeName): { sizePt: number; leadPt: number } {
  const r = (pt: number) => Math.round(pt * t.size.scale * 100) / 100;
  return { sizePt: r(SIZE_PT[s][0]), leadPt: r(SIZE_PT[s][1]) };
}

export interface HeaderLayout {
  /** Top of the header column below the top of the page (beamer). */
  columnTopCm: number;
  lines: HeaderLine[];
  /** End of the header (and of beamer's headline box) below its last baseline. */
  endDepthCm: number;
}

/** The header's lines from top to bottom, and where it starts and ends. */
export function headerLayout(t: Theme, hasContact: boolean): HeaderLayout {
  const T = t.titleSizePt;
  const below = (s: SizeName, gapCm: number) => {
    const f = beamerFontSize(t, s);
    return { ...f, firstBaselineCm: gapCm + f.leadPt * PT_CM };
  };
  const lines: HeaderLine[] = [
    { key: 'title', sizePt: T, leadPt: TITLE_LEAD * T, firstBaselineCm: t.spacing.headerTopCm + TITLE_ASCENT * T * PT_CM },
    { key: 'authors', ...below(t.authorSize, t.spacing.titleGapCm) },
    { key: 'institute', ...below(t.institutionSize, INSTITUTE_GAP * beamerFontSize(t, 'normal').sizePt * PT_CM) },
  ];
  if (hasContact) lines.push({ key: 'contact', ...below('large', t.spacing.contactGapCm) });
  return {
    columnTopCm: beamerFontSize(t, 'tiny').leadPt * PT_CM,
    lines,
    endDepthCm: LAST_DEPTH * lines[lines.length - 1].sizePt * PT_CM,
  };
}

/** Baseline of the contact line below the top of the page, for a title of that many lines. */
export function contactBaselineCm(t: Theme, title: string): number {
  const h = headerLayout(t, true);
  const n = (l: HeaderLine) => (l.key === 'title' ? title.split('\n').length : 1);
  return h.columnTopCm + h.lines.reduce((y, l) => y + l.firstBaselineCm + (n(l) - 1) * l.leadPt * PT_CM, 0);
}

/**
 * Space above the contact line that puts it at the height it has in a reference header (where header
 * artwork draws its contact bar), for another theme or another number of title lines. Only the title's
 * explicit lines are counted: authors and affiliations are taken as one line each, as wrapping is unknown.
 */
export function contactGapOnBar(ref: Theme, refTitle: string, t: Theme, title: string): number {
  return Math.round((t.spacing.contactGapCm + contactBaselineCm(ref, refTitle) - contactBaselineCm(t, title)) * 100) / 100;
}
