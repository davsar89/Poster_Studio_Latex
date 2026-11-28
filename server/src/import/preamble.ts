/**
 * Preamble and theme (.sty) analysis for the importer: which preamble statements become
 * user macros / extra preamble, beamerposter size, fonts, colours, background, header
 * and footer details.
 */
import { SIZES, type SizeName, type Theme } from '@ps/shared';
import { argOf, maskComments, parseKeyVals, tokenize, type Stmt } from './scan.js';

// ---------------------------------------------------------------------------
// Colours (xcolor subset)

const BASE_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#00ff00',
  blue: '#0000ff',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  yellow: '#ffff00',
  gray: '#808080',
  darkgray: '#404040',
  lightgray: '#bfbfbf',
  brown: '#bf8040',
  lime: '#bfff00',
  olive: '#808000',
  orange: '#ff8000',
  pink: '#ffbfbf',
  purple: '#bf0040',
  teal: '#008080',
  violet: '#800080',
};

type Rgb = [number, number, number]; // 0..1

const toHex = (c: Rgb) =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const fromHex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;

export class ColorTable {
  private map = new Map<string, string>(Object.entries(BASE_COLORS));

  /** Convert an xcolor model + spec ("RGB", "89, 11, 119") to #rrggbb. */
  static convert(model: string, spec: string): string | null {
    const m = model.split('/')[0].trim();
    const nums = spec.split(/[\s,]+/).filter(Boolean).map(Number);
    const ok = (n: number) => nums.length >= n && nums.slice(0, n).every((x) => Number.isFinite(x));
    switch (m) {
      case 'RGB':
        return ok(3) ? toHex([nums[0] / 255, nums[1] / 255, nums[2] / 255]) : null;
      case 'rgb':
        return ok(3) ? toHex([nums[0], nums[1], nums[2]]) : null;
      case 'HTML': {
        const h = spec.trim().replace(/^#/, '');
        return /^[0-9a-fA-F]{6}$/.test(h) ? '#' + h.toLowerCase() : null;
      }
      case 'cmyk':
        return ok(4) ? toHex([0, 1, 2].map((i) => 1 - Math.min(1, nums[i] + nums[3])) as Rgb) : null;
      case 'cmy':
        return ok(3) ? toHex([1 - nums[0], 1 - nums[1], 1 - nums[2]]) : null;
      case 'gray':
        return ok(1) ? toHex([nums[0], nums[0], nums[0]]) : null;
      default:
        return null;
    }
  }

  define(name: string, model: string, spec: string) {
    const hex = model.trim() === 'named' ? this.resolve(spec) : ColorTable.convert(model, spec);
    if (hex) this.map.set(name.trim(), hex);
  }
  set(name: string, hex: string) {
    this.map.set(name.trim(), hex);
  }
  has(name: string) {
    return this.map.has(name.trim());
  }

  /** Resolve a colour expression: name, "red!50!black", "red!30" (mix with white), "-red". */
  resolve(expr: string): string | null {
    let e = expr.replace(/\s+/g, '');
    if (!e) return null;
    let complement = false;
    while (e.startsWith('-')) {
      complement = !complement;
      e = e.slice(1);
    }
    const parts = e.split('!');
    const first = this.map.get(parts[0]);
    if (!first) return null;
    let c = fromHex(first);
    for (let k = 1; k < parts.length; k += 2) {
      const p = parseFloat(parts[k]);
      if (!Number.isFinite(p)) return null;
      const other = parts[k + 1] !== undefined ? this.map.get(parts[k + 1]) : '#ffffff';
      if (!other) return null;
      const o = fromHex(other);
      c = c.map((v, i) => (v * p) / 100 + o[i] * (1 - p / 100)) as Rgb;
    }
    if (complement) c = c.map((v) => 1 - v) as Rgb;
    return toHex(c);
  }
}

// ---------------------------------------------------------------------------
// Main preamble

/** Packages the generated poster already loads (or replaces by the theme / font preset). */
const STANDARD_PACKAGES = new Set([
  'inputenc',
  'natbib',
  'amsmath',
  'amssymb',
  'amsfonts',
  'xspace',
  'multicol',
  'graphicx',
  'graphics',
  'textcomp',
  'capt-of',
  'beamerposter',
  'xcolor',
  'color',
  'hyperref',
  'pxfonts',
  'eulervm',
  'lmodern',
  'sourcesanspro',
  'mathpazo',
  'palatino',
  'helvet',
]);
const FONT_PACKAGES = new Set(['pxfonts', 'eulervm', 'lmodern', 'sourcesanspro', 'mathpazo', 'palatino', 'helvet']);
const DEFAULT_NATBIB = 'square,sort,authoryear';
/** natbib options that \setcitestyle understands. */
const CITESTYLE_OPTS = new Set(['authoryear', 'numbers', 'super', 'square', 'round', 'curly', 'angle', 'semicolon', 'comma', 'colon']);

const DEFINITION_CMDS = new Set([
  'newcommand',
  'renewcommand',
  'providecommand',
  'DeclareRobustCommand',
  'DeclareMathOperator',
  'def',
  'gdef',
  'edef',
  'xdef',
  'let',
  'newenvironment',
  'renewenvironment',
  'NewDocumentCommand',
  'RenewDocumentCommand',
  'ProvideDocumentCommand',
]);
/** Beamer appearance settings: replaced by the Poster Studio theme, kept commented out. */
const BEAMER_STYLE_CMDS = new Set([
  'setbeamercolor',
  'setbeamerfont',
  'setbeamertemplate',
  'setbeamersize',
  'usecaptiontemplate',
  'addtobeamertemplate',
  'defbeamertemplate',
  'setbeamercovered',
  'beamertemplatenavigationsymbolsempty',
  'usebackgroundtemplate',
]);
const THEME_CMDS = new Set(['usetheme', 'usecolortheme', 'usefonttheme', 'useinnertheme', 'useoutertheme']);

export interface PreambleInfo {
  docClass: string;
  docOptions: string[];
  title?: string;
  shortTitle?: string;
  subtitle?: string;
  author?: string;
  shortAuthor?: string;
  institute?: string;
  bibStyle?: string;
  posterSize: { widthCm: number; heightCm: number; scale: number } | null;
  font: Theme['font'];
  macros: string[];
  extra: string[];
  /** xparse-like signatures of user macros/environments, for the parser. */
  macroSigs: Record<string, string>;
  envSigs: Record<string, string>;
  /** Zero-argument macros whose body is plain text (expanded in text). */
  textMacros: Map<string, string>;
  graphicsPaths: string[];
  /** Names of (possibly local) .sty files that make up the beamer theme. */
  themeSty: string[];
  /** Number of beamer appearance settings that were commented out. */
  styleSettings: number;
  warnings: string[];
}

const strip = (s: string | undefined) => (s ?? '').trim();
const csName = (s: string) => s.trim().replace(/^\{?\s*\\/, '').replace(/\s*\}?$/, '');

/** beamerposter size options → paper size in cm and the effective font scale. */
export function posterSizeFromOptions(opts: string): { widthCm: number; heightCm: number; scale: number } {
  const kv = parseKeyVals(opts);
  const table: Record<string, [number, number, number]> = {
    a0b: [119, 88, 1],
    a0: [118.9, 84.1, 1],
    a1: [84.1, 59.4, 0.70710678],
    a2: [59.4, 42, 0.5],
    a3: [42, 29.7, 0.35355339],
    a4: [29.7, 21, 0.25],
  };
  const size = (kv.size || 'a0').trim();
  const userScale = parseFloat(kv.scale ?? '1') || 1;
  let w: number;
  let h: number;
  let fs = 1;
  if (size === 'custom') {
    w = parseFloat(kv.width ?? '') || table.a0[0];
    h = parseFloat(kv.height ?? '') || table.a0[1];
  } else {
    [w, h, fs] = table[size] ?? table.a0;
    if ((kv.orientation ?? 'portrait').trim() !== 'landscape') [w, h] = [h, w];
  }
  const r = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
  return { widthCm: r(w, 2), heightCm: r(h, 2), scale: r(userScale * fs) };
}

/** Comment a statement out (used for beamer styling replaced by the theme). */
const commentOut = (text: string) =>
  text
    .split('\n')
    .map((l) => '% ' + l)
    .join('\n');

/** Count TeX parameters (#1 #2 …) in the parameter text of a \def. */
function defParams(text: string): number {
  const m = /^\\[gex]?def\s*\\[A-Za-z@]+([^{]*)\{/.exec(text);
  return m ? (m[1].match(/#\d/g) ?? []).length : 0;
}

/** Is a macro body plain text (safe to expand into a text node)? */
const isPlainText = (s: string) => /^[^\\{}$%&#^_~]*$/.test(s);

/** Packages that fight with the poster page setup. */
const PAGE_PACKAGES = new Set(['geometry', 'fullpage', 'a4wide', 'anysize']);
/** Does a local .sty look like a beamer theme (replaced by the Poster Studio theme)? */
const isThemeSty = (name: string, text: string) => /^beamer(color|font|inner|outer)?theme/.test(name) || /\\(setbeamertemplate|usebackgroundtemplate)\b/.test(text);

/**
 * Classify the main preamble. `localSty` returns the text of a .sty file present in the
 * upload (local packages are inlined: the build folder only contains generated files).
 */
export function analyzePreamble(src: string, localSty: (name: string) => string | null = () => null): PreambleInfo {
  const info: PreambleInfo = {
    docClass: '',
    docOptions: [],
    posterSize: null,
    font: 'lmodern',
    macros: [],
    extra: [],
    macroSigs: {},
    envSigs: {},
    textMacros: new Map(),
    graphicsPaths: [],
    themeSty: [],
    styleSettings: 0,
    warnings: [],
  };
  const fonts = new Set<string>();
  const fontThemes = new Set<string>();
  let extraPackageSeen = false;

  const visit = (stmts: Stmt[]) => {
    for (const st of stmts) {
      const c = st.cmd;
      if (c === '') {
        info.extra.push(st.text);
        continue;
      }
      if (c === 'documentclass') {
        info.docClass = strip(argOf(st, '{'));
        info.docOptions = strip(argOf(st, '[')).split(',').map((s) => s.trim()).filter(Boolean);
        continue;
      }
      if (c === 'mode') {
        const body = argOf(st, '{');
        if (body !== undefined) visit(tokenize(body));
        continue;
      }
      if (THEME_CMDS.has(c)) {
        const names = strip(argOf(st, '{')).split(',').map((s) => s.trim());
        const prefix = { usetheme: 'beamertheme', usecolortheme: 'beamercolortheme', usefonttheme: 'beamerfonttheme', useinnertheme: 'beamerinnertheme', useoutertheme: 'beameroutertheme' }[c]!;
        for (const n of names) info.themeSty.push(prefix + n);
        if (c === 'usefonttheme') names.forEach((n) => fontThemes.add(n));
        continue;
      }
      if (c === 'usepackage' || c === 'RequirePackage') {
        const opts = argOf(st, '[');
        const names = strip(argOf(st, '{')).split(',').map((s) => s.trim()).filter(Boolean);
        names.filter((n) => FONT_PACKAGES.has(n)).forEach((n) => fonts.add(n));
        if (names.includes('natbib') && opts !== undefined) {
          const o = opts.split(',').map((s) => s.trim()).filter(Boolean);
          if (o.slice().sort().join(',') !== DEFAULT_NATBIB.split(',').sort().join(',')) {
            const style = o.filter((x) => CITESTYLE_OPTS.has(x));
            if (style.length) info.extra.push(`\\setcitestyle{${style.join(',')}}`);
            const other = o.filter((x) => !CITESTYLE_OPTS.has(x) && x !== 'sort');
            if (other.length) info.warnings.push(`natbib options ${other.join(', ')} are not supported and were ignored.`);
          }
        }
        if (names.includes('beamerposter')) info.posterSize = posterSizeFromOptions(opts ?? '');
        const page = names.filter((n) => PAGE_PACKAGES.has(n));
        if (page.length) info.warnings.push(`${page.join(', ')} was dropped: the page size comes from the poster theme.`);
        let keep = names.filter((n) => !PAGE_PACKAGES.has(n) && (!STANDARD_PACKAGES.has(n) || ((n === 'xcolor' || n === 'hyperref') && opts)));
        // Local packages: themes are analysed separately; other .sty files are inlined.
        for (const n of keep) {
          const text = localSty(n);
          if (text === null) continue;
          if (isThemeSty(n, text)) info.themeSty.push(n);
          else {
            const body = text
              .replace(/\\(ProvidesPackage|NeedsTeXFormat|ExecuteOptions)\s*\{[^}]*\}(\s*\[[^\]]*\])?/g, '')
              .replace(/\\ProcessOptions\*?(\\relax)?/g, '')
              .replace(/\\endinput\b[\s\S]*$/, '');
            info.extra.push(`% ---- ${n}.sty (inlined from the upload)\n\\makeatletter\n${body.trim()}\n\\makeatother`);
          }
          keep = keep.filter((k) => k !== n);
        }
        if (!keep.length) continue;
        info.extra.push(keep.length === names.length ? st.text : `\\usepackage${opts !== undefined ? `[${opts}]` : ''}{${keep.join(',')}}`);
        extraPackageSeen = true;
        continue;
      }
      if (c === 'geometry') continue;
      if (c === 'bibliographystyle') {
        info.bibStyle = strip(argOf(st, '{'));
        continue;
      }
      if (c === 'title' || c === 'author') {
        const short = argOf(st, '[');
        const long = argOf(st, '{');
        if (c === 'title') (info.title = long), (info.shortTitle = short);
        else (info.author = long), (info.shortAuthor = short);
        continue;
      }
      if (c === 'subtitle') {
        info.subtitle = argOf(st, '{');
        continue;
      }
      if (c === 'institute') {
        info.institute = argOf(st, '{');
        continue;
      }
      if (c === 'date') continue; // not shown on posters
      if (c === 'graphicspath') {
        const inner = argOf(st, '{') ?? '';
        for (const m of inner.matchAll(/\{([^{}]*)\}/g)) info.graphicsPaths.push(m[1].trim().replace(/\/$/, ''));
        continue;
      }
      if (c === 'makeatletter' && /@poster@bibdone/.test(st.text)) continue; // Poster Studio already includes this fix
      if (BEAMER_STYLE_CMDS.has(c)) {
        info.extra.push(commentOut(st.text));
        info.styleSettings++;
        continue;
      }
      if (DEFINITION_CMDS.has(c)) {
        // \renewcommand of a package command must stay after that package
        if ((c === 'renewcommand' || c === 'renewenvironment') && extraPackageSeen) info.extra.push(st.text);
        else info.macros.push(st.text);
        registerDefinition(info, st);
        continue;
      }
      info.extra.push(st.text);
    }
  };
  visit(tokenize(src));

  // font preset
  if (fonts.has('sourcesanspro')) info.font = 'sourcesans';
  else if (fontThemes.has('serif') && (fonts.has('pxfonts') || fonts.has('mathpazo') || fonts.has('palatino'))) info.font = 'palatino';
  else if (fonts.has('pxfonts') || fonts.has('eulervm') || fonts.has('helvet')) info.font = 'helvetica-euler';
  else info.font = 'lmodern';

  if (info.docClass && info.docClass !== 'beamer') info.warnings.push(`Document class "${info.docClass}" is not beamer: only beamer posters are fully supported.`);
  const otherOpts = info.docOptions.filter((o) => !/^(final|draft|\d+pt|t|c|b|handout|compress|xcolor=.*|hyperref=.*)$/.test(o));
  if (otherOpts.length) info.warnings.push(`Document class options ignored: ${otherOpts.join(', ')}.`);
  return info;
}

/** Record parser signatures and plain-text expansions for a user definition. */
function registerDefinition(info: PreambleInfo, st: Stmt) {
  const c = st.cmd;
  if (c === 'newcommand' || c === 'renewcommand' || c === 'providecommand' || c === 'DeclareRobustCommand') {
    const nameArg = st.args.find((a) => a.open === '{' || a.open === '');
    if (!nameArg) return;
    const name = csName(nameArg.inner);
    const brackets = st.args.filter((a) => a.open === '[');
    const n = parseInt(brackets[0]?.inner ?? '0', 10) || 0;
    const bodies = st.args.filter((a) => a.open === '{' && a !== nameArg);
    const body = bodies[bodies.length - 1]?.inner ?? '';
    if (n > 0) info.macroSigs[name] = (brackets.length > 1 ? ['o', ...Array(n - 1).fill('m')] : Array(n).fill('m')).join(' ');
    else if (isPlainText(body)) info.textMacros.set(name, body);
  } else if (c === 'def' || c === 'gdef' || c === 'edef' || c === 'xdef') {
    const name = csName(st.args[0]?.inner ?? '');
    const n = defParams(st.text);
    if (n > 0) info.macroSigs[name] = Array(n).fill('m').join(' ');
    else if (isPlainText(st.args[1]?.inner ?? '\\')) info.textMacros.set(name, st.args[1].inner);
  } else if (c === 'newenvironment' || c === 'renewenvironment') {
    const name = strip(argOf(st, '{'));
    const brackets = st.args.filter((a) => a.open === '[');
    const n = parseInt(brackets[0]?.inner ?? '0', 10) || 0;
    if (n > 0) info.envSigs[name] = (brackets.length > 1 ? ['o', ...Array(n - 1).fill('m')] : Array(n).fill('m')).join(' ');
  }
}

/** Names defined by a definition statement (macro names without backslash, or colour names). */
export function definedName(st: Stmt): string | null {
  if (st.cmd === 'definecolor' || st.cmd === 'colorlet') return strip(argOf(st, '{'));
  if (DEFINITION_CMDS.has(st.cmd)) {
    if (st.cmd === 'newenvironment' || st.cmd === 'renewenvironment') return strip(argOf(st, '{'));
    const a = st.args.find((x) => x.open === '{' || x.open === '');
    return a ? csName(a.inner) : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Theme (.sty files and beamer settings in the main preamble)

export interface ThemeSource {
  text: string;
  dir: string; // folder of the file (for the background image)
  isSty: boolean;
}

export interface ThemeInfo {
  colors: Partial<Theme['colors']>;
  background?: { kind: 'image'; file: string; dir: string } | { kind: 'solid'; color: string };
  contact?: string;
  /** Footline parts: literal text, 'title', 'author', or undefined if not found. */
  footer?: { left: string; right: string; show: boolean };
  titleSizePt?: number;
  authorSize?: SizeName;
  institutionSize?: SizeName;
  blockTitleSize?: SizeName;
  rounded?: boolean;
  /** Definitions found in local .sty files (offered to the body if it uses them). */
  styDefs: { name: string; text: string; isColor: boolean; hex?: string }[];
}

const SIZE_RE = '(tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)';
const sizeName = (s: string): SizeName => (s === 'normalsize' ? 'normal' : (s as SizeName));

/** Analyse colours, background, headline and footline of the local theme files + main preamble. */
export function analyzeTheme(sources: ThemeSource[], colors: ColorTable): ThemeInfo {
  const out: ThemeInfo = { colors: {}, styDefs: [] };
  const beamer: Record<string, { fg?: string; bg?: string }> = {};
  let blended: string | undefined;
  let headline: string | undefined;
  let footline: string | undefined;

  const bgImage = (inner: string, dir: string) => {
    const m = /\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/.exec(maskComments(inner));
    if (m) out.background = { kind: 'image', file: m[1].trim(), dir };
  };

  const visit = (stmts: Stmt[], src: ThemeSource) => {
    for (const st of stmts) {
      const a = st.args.filter((x) => x.open === '{').map((x) => x.inner);
      switch (st.cmd) {
        case 'mode':
          if (a[0] !== undefined) visit(tokenize(a[0], src.isSty), src);
          break;
        case 'definecolor':
          if (a.length >= 3) {
            colors.define(a[0], a[1], a[2]);
            if (src.isSty) out.styDefs.push({ name: a[0].trim(), text: st.text, isColor: true, hex: colors.resolve(a[0]) ?? undefined });
          }
          break;
        case 'colorlet':
          if (a.length >= 2) {
            const hex = colors.resolve(a[1]);
            if (a[0].trim() === 'beamer@blendedblue') blended = hex ?? blended;
            else if (hex) {
              colors.set(a[0], hex);
              if (src.isSty) out.styDefs.push({ name: a[0].trim(), text: st.text, isColor: true, hex });
            }
          }
          break;
        case 'setbeamercolor':
          if (a.length >= 2) {
            const kv = parseKeyVals(a[1]);
            const name = a[0].trim();
            const cur = (beamer[name] ??= {});
            if (kv.parent && beamer[kv.parent.trim()]) Object.assign(cur, beamer[kv.parent.trim()]);
            if (kv.fg) cur.fg = colors.resolve(kv.fg) ?? cur.fg;
            if (kv.bg) cur.bg = colors.resolve(kv.bg) ?? cur.bg;
          }
          break;
        case 'setbeamerfont': {
          const m = new RegExp(`size\\s*=\\s*\\\\${SIZE_RE}\\b`).exec(a[1] ?? '');
          if (m && a[0]?.trim() === 'block title') out.blockTitleSize = sizeName(m[1]);
          break;
        }
        case 'usebackgroundtemplate':
          if (a[0] !== undefined) bgImage(a[0], src.dir);
          break;
        case 'setbeamertemplate': {
          const what = a[0]?.trim();
          const body = a[1];
          const opt = argOf(st, '[');
          if ((what === 'background canvas' || what === 'background') && body !== undefined) bgImage(body, src.dir);
          else if (what === 'headline' && body !== undefined) headline = body;
          else if (what === 'footline' && body !== undefined) footline = body;
          else if (what === 'blocks' && opt !== undefined) out.rounded = /rounded/.test(opt);
          break;
        }
        default:
          if (src.isSty && DEFINITION_CMDS.has(st.cmd)) {
            const name = definedName(st);
            if (name) out.styDefs.push({ name, text: st.text, isColor: false });
          }
      }
    }
  };
  for (const s of sources) visit(tokenize(s.text, s.isSty), s);

  const pick = (...xs: (string | undefined)[]) => xs.find(Boolean);
  const c = out.colors;
  const set = <K extends keyof Theme['colors']>(k: K, v: string | undefined) => {
    if (v) c[k] = v;
  };
  set('primary', pick(beamer['title in headline']?.fg, beamer['title']?.fg, beamer['structure']?.fg, blended));
  set('secondary', pick(beamer['block title']?.bg, beamer['footline']?.bg, beamer['palette primary']?.bg));
  set('blockTitleText', beamer['block title']?.fg);
  set('blockBody', beamer['block body']?.bg);
  set('highlightBody', beamer['block body example']?.bg);
  set('alertTitle', beamer['block title alerted']?.bg);
  set('text', pick(beamer['normal text']?.fg, beamer['block body']?.fg));
  set('authors', pick(beamer['author in headline']?.fg, beamer['author']?.fg));
  const canvas = beamer['background canvas']?.bg;
  if (!out.background && canvas && canvas !== '#ffffff') out.background = { kind: 'solid', color: canvas };

  if (headline) {
    const h = maskComments(headline);
    const contact = /Contact\s*:?\s*([^{}\\\n]*[^{}\\\s])/i.exec(h);
    const email = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(h);
    if (contact) out.contact = `Contact: ${contact[1].trim()}`;
    else if (email) out.contact = email[0];
    const fs = /\\fontsize\s*\{\s*([\d.]+)\s*(?:pt)?\s*\}/.exec(h);
    if (fs) out.titleSizePt = parseFloat(fs[1]);
    const au = new RegExp(`\\\\${SIZE_RE}\\s*\\{?\\s*\\\\insertauthor`).exec(h);
    if (au) out.authorSize = sizeName(au[1]);
    const inst = new RegExp(`\\\\${SIZE_RE}\\s*\\{?\\s*(?:\\\\textit\\s*\\{\\s*|\\\\itshape\\s*)?\\\\insertinstitute`).exec(h);
    if (inst) out.institutionSize = sizeName(inst[1]);
  }
  if (footline !== undefined) {
    const f = maskComments(footline).trim();
    if (!f) out.footer = { left: '', right: '', show: false };
    else {
      const inner = /\\begin\{beamercolorbox\}(?:\[[^\]]*\])?\{[^}]*\}([\s\S]*)\\end\{beamercolorbox\}/.exec(f)?.[1] ?? f;
      const [l, r = ''] = inner.split(/\\hfill\b/);
      out.footer = { left: footPart(l), right: footPart(r), show: true };
    }
  }
  return out;
}

/** Reduce one side of a footline to 'title', 'author', literal text or ''. */
function footPart(s: string): string {
  if (/\\insert(short)?title\b/.test(s)) return 'title';
  if (/\\insert(short)?author\b/.test(s)) return 'author';
  const t = s
    .replace(new RegExp(`\\\\(textbf|textit|textsc|emph|bfseries|itshape|${SIZE_RE.slice(1, -1)})\\b`, 'g'), '')
    .replace(/\\usebeamer(font|color)\*?\{[^}]*\}/g, '')
    .replace(/[{}]/g, '')
    .trim();
  return /\\/.test(t) ? '' : t;
}

export const isSizeName = (s: string): s is SizeName => (SIZES as readonly string[]).includes(s);
