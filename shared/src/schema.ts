import { z } from 'zod';

export const SCHEMA_VERSION = 2;

/** LaTeX font size commands, in increasing order. 'normal' = \normalsize. */
export const SIZES = ['tiny', 'scriptsize', 'footnotesize', 'small', 'normal', 'large', 'Large', 'LARGE', 'huge', 'Huge'] as const;
export type SizeName = (typeof SIZES)[number];

/** beamerposter base sizes (pt) before scaling, from beamerposter.sty. */
export const SIZE_PT: Record<SizeName, [number, number]> = {
  tiny: [12, 14],
  scriptsize: [14.4, 18],
  footnotesize: [17.28, 22],
  small: [20.74, 25],
  normal: [24.88, 30],
  large: [29.86, 37],
  Large: [35.83, 45],
  LARGE: [43, 54],
  huge: [51.6, 64],
  Huge: [61.92, 77],
};

export const SIZE_LABEL: Record<SizeName, string> = {
  tiny: 'Tiny',
  scriptsize: 'XXS',
  footnotesize: 'XS',
  small: 'Small',
  normal: 'Normal',
  large: 'Large',
  Large: 'XL',
  LARGE: 'XXL',
  huge: 'Huge',
  Huge: 'Giant',
};

// ---------------------------------------------------------------------------
// Rich text (ProseMirror / TipTap JSON)
// Nodes: doc, paragraph, bulletList, orderedList, listItem, text, hardBreak,
//        inlineMath{latex}, displayMath{latex,numbered}, citation{keys[]},
//        rawInline{latex}, figure{asset,widthPct,align,caption}
// Marks: bold, italic, underline, strike, superscript, subscript,
//        textStyle{color}, size{size}, link{href}
export interface RichMark {
  type: string;
  attrs?: Record<string, any>;
}
export interface RichNode {
  type: string;
  attrs?: Record<string, any>;
  content?: RichNode[];
  text?: string;
  marks?: RichMark[];
}
export type RichDoc = RichNode & { type: 'doc' };

const richNode: z.ZodType<RichNode> = z.lazy(() =>
  z.object({
    type: z.string(),
    attrs: z.record(z.string(), z.any()).optional(),
    content: z.array(richNode).optional(),
    text: z.string().optional(),
    marks: z.array(z.object({ type: z.string(), attrs: z.record(z.string(), z.any()).optional() })).optional(),
  }),
);

// ---------------------------------------------------------------------------
// Elements
export type Align = 'left' | 'center' | 'right';

interface ElementBase {
  id: string;
  /** Extra space before/after, in em. Only for fine tuning ("Advanced"). */
  spaceBefore?: number;
  spaceAfter?: number;
  size?: SizeName;
  hidden?: boolean;
}

export interface TextElement extends ElementBase {
  type: 'text';
  doc: RichDoc;
}
export interface EquationElement extends ElementBase {
  type: 'equation';
  latex: string;
  numbered: boolean;
}
export interface ImageElement extends ElementBase {
  type: 'image';
  asset: string;
  /** Width in % of the available line width (may exceed 100). */
  widthPct: number;
  align: Align;
  /** One paragraph of inline content (text with marks, inline math, citations); also a figure node's caption attr. */
  caption?: RichDoc;
  /** Auto-fit may scale this image by ±15 % to remove gaps/overflow. */
  flexible: boolean;
}
export interface SplitColumn {
  id: string;
  ratio: number;
  content: Element[];
}
export interface SplitElement extends ElementBase {
  type: 'split';
  columns: SplitColumn[];
  valign: 'top' | 'center';
  /** When every sub-column holds one image, size columns so images share one height. */
  matchHeights: boolean;
}
export interface FlowElement extends ElementBase {
  type: 'flow';
  count: number;
  content: Element[];
}
export interface SpacerElement extends ElementBase {
  type: 'spacer';
  height: number; // em, may be negative
}
export interface ReferencesElement extends ElementBase {
  type: 'references';
}
export interface RawElement extends ElementBase {
  type: 'raw';
  latex: string;
  note?: string;
}
export type Element =
  | TextElement
  | EquationElement
  | ImageElement
  | SplitElement
  | FlowElement
  | SpacerElement
  | ReferencesElement
  | RawElement;
export type ElementType = Element['type'];

export type BlockVariant = 'default' | 'highlight' | 'alert' | 'plain';
export interface Block {
  id: string;
  title: string;
  variant: BlockVariant;
  content: Element[];
  hidden?: boolean;
}
export interface Column {
  id: string;
  width: number; // fraction of the text width
  blocks: Block[];
}

export interface Author {
  id: string;
  name: string;
  affiliations: number[]; // 1-based indices into meta.affiliations
  presenting: boolean;
}

/** A logo image in the top corners of the poster (institution logos, sponsors, a photo...). */
export interface HeaderLogo {
  id: string;
  asset: string;
  /** Printed height in cm; the width follows the image's shape. */
  heightCm: number;
}

/** Logos on the left and right of the header, laid out in a row each (left to right in list order). */
export interface HeaderLogos {
  left: HeaderLogo[];
  right: HeaderLogo[];
  /** Distance from the top edge of the page to the top of the logos. */
  topCm: number;
  /** Distance from the left / right page edge to the first logo. */
  marginCm: number;
  /** Space between neighbouring logos. */
  gapCm: number;
}

export interface PosterMeta {
  title: string; // "\n" = line break; $..$ = math
  authors: Author[];
  authorsSuffix: string; // e.g. "and the Example Team"
  affiliations: string[];
  contact: string;
  footerLeft: string; // empty = title
  footerRight: string;
  logos: HeaderLogos;
}

export type ColumnBottoms = 'distribute' | 'natural';
export type FontPreset = 'helvetica-euler' | 'palatino' | 'lmodern' | 'sourcesans';

export interface Theme {
  size: { widthCm: number; heightCm: number; scale: number };
  colors: {
    primary: string; // title, bullets, structure
    secondary: string; // block title bar, footer
    blockTitleText: string;
    blockBody: string;
    highlightBody: string;
    alertTitle: string;
    text: string;
    authors: string;
    contact: string;
  };
  background: { type: 'none' | 'solid' | 'image'; color: string; asset: string };
  font: FontPreset;
  titleSizePt: number;
  authorSize: SizeName;
  institutionSize: SizeName;
  blockTitleSize: SizeName;
  bodySize: SizeName;
  block: { rounded: boolean; titleAlign: 'left' | 'center' };
  spacing: {
    paragraphGap: number; // em
    paragraphIndent: number; // em (first line indent, 0 = block paragraphs)
    listItemGap: number; // em
    figureGap: number; // em
    elementGap: number; // em
    blockGap: number; // em
    columnSepCm: number;
    headerTopCm: number; // space above the title (shared/src/header.ts)
    titleGapCm: number; // space between the title and the authors
    contactGapCm: number; // space above the contact line, which header artwork often frames
    headerBottomCm: number; // space between header and columns
  };
  columnBottoms: ColumnBottoms;
  footer: { show: boolean };
  figureNumbers: boolean; // "Figure 1:", "Figure 2:", ... instead of "Figure:"
}

export interface LatexSettings {
  macros: string;
  extraPreamble: string;
  bibStyle: string;
  citeCommand: 'citep' | 'citet' | 'cite';
  /** Imported posters: raw LaTeX only compiles after the user trusts it. */
  trusted: boolean;
}

export interface Poster {
  schemaVersion: number;
  meta: PosterMeta;
  theme: Theme;
  latex: LatexSettings;
  columns: Column[];
}

// ---------------------------------------------------------------------------
// zod validation (server side guard against corrupt saves)
const sizeEnum = z.enum(SIZES);
const base = {
  id: z.string(),
  spaceBefore: z.number().optional(),
  spaceAfter: z.number().optional(),
  size: sizeEnum.optional(),
  hidden: z.boolean().optional(),
};
export const elementSchema: z.ZodType<Element> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ ...base, type: z.literal('text'), doc: richNode as z.ZodType<RichDoc> }),
    z.object({ ...base, type: z.literal('equation'), latex: z.string(), numbered: z.boolean() }),
    z.object({
      ...base,
      type: z.literal('image'),
      asset: z.string(),
      widthPct: z.number(),
      align: z.enum(['left', 'center', 'right']),
      caption: (richNode as z.ZodType<RichDoc>).optional(),
      flexible: z.boolean(),
    }),
    z.object({
      ...base,
      type: z.literal('split'),
      columns: z.array(z.object({ id: z.string(), ratio: z.number(), content: z.array(elementSchema) })),
      valign: z.enum(['top', 'center']),
      matchHeights: z.boolean(),
    }),
    z.object({ ...base, type: z.literal('flow'), count: z.number(), content: z.array(elementSchema) }),
    z.object({ ...base, type: z.literal('spacer'), height: z.number() }),
    z.object({ ...base, type: z.literal('references') }),
    z.object({ ...base, type: z.literal('raw'), latex: z.string(), note: z.string().optional() }),
  ]),
);

const blockSchema = z.object({
  id: z.string(),
  title: z.string(),
  variant: z.enum(['default', 'highlight', 'alert', 'plain']),
  content: z.array(elementSchema),
  hidden: z.boolean().optional(),
});

export const posterSchema = z.object({
  schemaVersion: z.number(),
  meta: z.object({
    title: z.string(),
    authors: z.array(
      z.object({ id: z.string(), name: z.string(), affiliations: z.array(z.number()), presenting: z.boolean() }),
    ),
    authorsSuffix: z.string(),
    affiliations: z.array(z.string()),
    contact: z.string(),
    footerLeft: z.string(),
    footerRight: z.string(),
    logos: z
      .object({
        left: z.array(z.object({ id: z.string(), asset: z.string(), heightCm: z.number() })),
        right: z.array(z.object({ id: z.string(), asset: z.string(), heightCm: z.number() })),
        topCm: z.number(),
        marginCm: z.number(),
        gapCm: z.number(),
      })
      .default({ left: [], right: [], topCm: 0.8, marginCm: 1.5, gapCm: 0.6 }),
  }),
  theme: z.object({
    size: z.object({ widthCm: z.number(), heightCm: z.number(), scale: z.number() }),
    colors: z.object({
      primary: z.string(),
      secondary: z.string(),
      blockTitleText: z.string(),
      blockBody: z.string(),
      highlightBody: z.string(),
      alertTitle: z.string(),
      text: z.string(),
      authors: z.string(),
      contact: z.string(),
    }),
    background: z.object({ type: z.enum(['none', 'solid', 'image']), color: z.string(), asset: z.string() }),
    font: z.enum(['helvetica-euler', 'palatino', 'lmodern', 'sourcesans']),
    titleSizePt: z.number(),
    authorSize: sizeEnum,
    institutionSize: sizeEnum,
    blockTitleSize: sizeEnum,
    bodySize: sizeEnum,
    block: z.object({ rounded: z.boolean(), titleAlign: z.enum(['left', 'center']) }),
    spacing: z.object({
      paragraphGap: z.number(),
      paragraphIndent: z.number(),
      listItemGap: z.number(),
      figureGap: z.number(),
      elementGap: z.number(),
      blockGap: z.number(),
      columnSepCm: z.number(),
      headerTopCm: z.number(),
      titleGapCm: z.number(),
      contactGapCm: z.number(),
      headerBottomCm: z.number(),
    }),
    columnBottoms: z.enum(['distribute', 'natural']),
    footer: z.object({ show: z.boolean() }),
    figureNumbers: z.boolean(),
  }),
  latex: z.object({
    macros: z.string(),
    extraPreamble: z.string(),
    bibStyle: z.string(),
    citeCommand: z.enum(['citep', 'citet', 'cite']),
    trusted: z.boolean(),
  }),
  columns: z.array(z.object({ id: z.string(), width: z.number(), blocks: z.array(blockSchema) })),
}) as z.ZodType<Poster>;
