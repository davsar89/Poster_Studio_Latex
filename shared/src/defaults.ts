import { SCHEMA_VERSION, type Poster, type Theme, type Block, type Element, type RichDoc, type RichNode } from './schema.js';

export function newId(prefix = 'e'): string {
  return prefix + Math.random().toString(36).slice(2, 9);
}

export const DEFAULT_THEME: Theme = {
  size: { widthCm: 160, heightCm: 96, scale: 0.9 },
  colors: {
    primary: '#590b77',
    secondary: '#763e9a',
    blockTitleText: '#ffffff',
    blockBody: '#ffffff',
    highlightBody: '#f0e6fa',
    alertTitle: '#b3261e',
    text: '#000000',
    authors: '#323232',
    contact: '#ffffff',
  },
  background: { type: 'none', color: '#ffffff', asset: '' },
  font: 'helvetica-euler',
  titleSizePt: 72,
  authorSize: 'Large',
  institutionSize: 'large',
  blockTitleSize: 'Large',
  bodySize: 'normal',
  block: { rounded: true, titleAlign: 'left' },
  spacing: {
    paragraphGap: 0.5,
    paragraphIndent: 0,
    listItemGap: 0.25,
    figureGap: 0.6,
    elementGap: 0.5,
    blockGap: 1.0,
    columnSepCm: 2,
    headerTopCm: 0.45,
    titleGapCm: 0.6,
    contactGapCm: 1.3,
    headerBottomCm: 1.5,
  },
  columnBottoms: 'distribute',
  footer: { show: true },
  figureNumbers: false,
};

export interface ThemePreset {
  id: string;
  name: string;
  colors: Theme['colors'];
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'agu-purple', name: 'AGU Purple', colors: DEFAULT_THEME.colors },
  {
    id: 'ocean',
    name: 'Ocean',
    colors: {
      primary: '#0b3d6b',
      secondary: '#1565a6',
      blockTitleText: '#ffffff',
      blockBody: '#ffffff',
      highlightBody: '#e3f0fb',
      alertTitle: '#b3261e',
      text: '#111111',
      authors: '#2b2b2b',
      contact: '#0b3d6b',
    },
  },
  {
    id: 'forest',
    name: 'Forest',
    colors: {
      primary: '#1b4d2e',
      secondary: '#2e7d4f',
      blockTitleText: '#ffffff',
      blockBody: '#ffffff',
      highlightBody: '#e6f4ea',
      alertTitle: '#a33a00',
      text: '#111111',
      authors: '#2b2b2b',
      contact: '#1b4d2e',
    },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    colors: {
      primary: '#1f2328',
      secondary: '#3d4450',
      blockTitleText: '#ffffff',
      blockBody: '#ffffff',
      highlightBody: '#f1f3f5',
      alertTitle: '#c2410c',
      text: '#111111',
      authors: '#3d4450',
      contact: '#3d4450',
    },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    colors: {
      primary: '#8a1c1c',
      secondary: '#c2410c',
      blockTitleText: '#ffffff',
      blockBody: '#ffffff',
      highlightBody: '#fff1e6',
      alertTitle: '#8a1c1c',
      text: '#111111',
      authors: '#2b2b2b',
      contact: '#8a1c1c',
    },
  },
  {
    id: 'contrast',
    name: 'High contrast',
    colors: {
      primary: '#000000',
      secondary: '#000000',
      blockTitleText: '#ffffff',
      blockBody: '#ffffff',
      highlightBody: '#fff7cc',
      alertTitle: '#b00020',
      text: '#000000',
      authors: '#000000',
      contact: '#000000',
    },
  },
];

export interface SizePreset {
  id: string;
  name: string;
  widthCm: number;
  heightCm: number;
}

export const SIZE_PRESETS: SizePreset[] = [
  { id: 'a0-landscape', name: 'A0 landscape (118.9 × 84.1 cm)', widthCm: 118.9, heightCm: 84.1 },
  { id: 'a0-portrait', name: 'A0 portrait (84.1 × 118.9 cm)', widthCm: 84.1, heightCm: 118.9 },
  // EGU General Assembly boards are landscape, 197.8 × 118.3 cm; its print service makes at most 160 × 91 cm.
  { id: 'egu-160x91', name: 'EGU print service (160 × 91 cm)', widthCm: 160, heightCm: 91 },
  { id: 'egu-board', name: 'EGU board, nearly full size (190 × 110 cm)', widthCm: 190, heightCm: 110 },
  { id: 'agu-160x96', name: '160 × 96 cm landscape (5:3)', widthCm: 160, heightCm: 96 },
  // AGU26: 44 × 44 in at most. Printed with the 1.6 cm margin download: 108.56 + 2 × 1.6 = 111.76 cm.
  { id: 'agu26-44in', name: 'Square 44 × 44 in (print with 1.6 cm margin)', widthCm: 108.56, heightCm: 108.56 },
  { id: 'agu-4x6', name: "4' × 6' landscape (183 × 122 cm)", widthCm: 182.88, heightCm: 121.92 },
  { id: 'agu-4x5', name: "4' × 5' landscape (152 × 122 cm)", widthCm: 152.4, heightCm: 121.92 },
  { id: 'agu-3x4', name: "3' × 4' landscape (122 × 91 cm)", widthCm: 121.92, heightCm: 91.44 },
  { id: 'a1-landscape', name: 'A1 landscape (84.1 × 59.4 cm)', widthCm: 84.1, heightCm: 59.4 },
  { id: 'a1-portrait', name: 'A1 portrait (59.4 × 84.1 cm)', widthCm: 59.4, heightCm: 84.1 },
];

export const FONT_PRESETS: { id: Theme['font']; name: string; description: string }[] = [
  { id: 'helvetica-euler', name: 'Helvetica + Euler math', description: 'Classic beamer look (pxfonts + eulervm)' },
  { id: 'palatino', name: 'Palatino serif', description: 'Elegant serif text and math' },
  { id: 'lmodern', name: 'Latin Modern Sans', description: 'Default LaTeX sans-serif' },
  { id: 'sourcesans', name: 'Source Sans Pro', description: 'Modern humanist sans (needs sourcesanspro)' },
];

export function paragraph(text = ''): RichNode {
  return text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' };
}

export function richDoc(...content: RichNode[]): RichDoc {
  return { type: 'doc', content: content.length ? content : [paragraph()] };
}

export function newElement(type: Element['type'], extra: Partial<Element> = {}): Element {
  const id = newId();
  switch (type) {
    case 'text':
      return { id, type, doc: richDoc(paragraph('New text')), ...(extra as any) };
    case 'equation':
      return { id, type, latex: 'E = mc^2', numbered: false, ...(extra as any) };
    case 'image':
      return { id, type, asset: '', widthPct: 100, align: 'center', flexible: true, ...(extra as any) };
    case 'split':
      return {
        id,
        type,
        valign: 'top',
        matchHeights: true,
        columns: [
          { id: newId('c'), ratio: 0.5, content: [] },
          { id: newId('c'), ratio: 0.5, content: [] },
        ],
        ...(extra as any),
      };
    case 'flow':
      return { id, type, count: 2, content: [], ...(extra as any) };
    case 'spacer':
      return { id, type, height: 1, ...(extra as any) };
    case 'references':
      return { id, type, size: 'small', ...(extra as any) };
    case 'raw':
      return { id, type, latex: '% raw LaTeX\n', ...(extra as any) };
  }
}

export function newBlock(title = 'New section', content?: Element[]): Block {
  return { id: newId('b'), title, variant: 'default', content: content ?? [newElement('text')] };
}

export function defaultLogos(): Poster['meta']['logos'] {
  return { left: [], right: [], topCm: 0.8, marginCm: 1.5, gapCm: 0.6 };
}

export function blankPoster(): Poster {
  return {
    schemaVersion: SCHEMA_VERSION,
    // The default template's header has a two-line title, one line of authors and one of affiliations; its
    // artwork's contact bar is placed for that (see contactGapOnBar).
    meta: {
      title: 'Your poster title,\nup to two lines',
      authors: [{ id: newId('a'), name: 'First Author', affiliations: [1], presenting: true }],
      authorsSuffix: '',
      affiliations: ['Your institution, City, Country'],
      contact: 'Meeting, City · Date, time · Contact: you@example.org',
      footerLeft: '',
      footerRight: '',
      logos: defaultLogos(),
    },
    theme: structuredClone(DEFAULT_THEME),
    latex: { macros: '', extraPreamble: '', bibStyle: 'abbrvnat_poster', citeCommand: 'citep', trusted: true },
    columns: [0, 1, 2].map((i) => ({
      id: newId('col'),
      width: 0.32,
      blocks: [newBlock(['Introduction', 'Methods', 'Results'][i])],
    })),
  };
}
