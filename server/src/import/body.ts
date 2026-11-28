/**
 * Converts the unified-latex AST of a beamer poster body into Poster Studio columns,
 * blocks and elements. Anything outside the supported subset is kept verbatim as a
 * `raw` element (block level) or a `rawInline` node (inside text).
 */
import {
  SIZE_PT,
  hasCaption,
  newId,
  walkRich,
  type Align,
  type Block,
  type Column,
  type Element,
  type ImageElement,
  type RichDoc,
  type RichMark,
  type RichNode,
  type SizeName,
} from '@ps/shared';
import { hexColor } from '../latex/escape.js';
import { ColorTable } from './preamble.js';
import { ACCENTS, SYMBOLS, applyAccent, lengthToEm, matchDelim, matchGroup, parseKeyVals, parseWidth, skipSpace } from './scan.js';

// ---------------------------------------------------------------------------
// unified-latex AST (only what we use)

export interface LArg {
  type: 'argument';
  content: LNode[];
  openMark: string;
  closeMark: string;
}
export interface LNode {
  type: string;
  content?: any; // string for string/macro/comment/verb, LNode[] for containers
  env?: string | LNode;
  args?: LArg[];
  position?: { start: { offset: number }; end: { offset: number } };
  leadingWhitespace?: boolean;
}

export const envName = (n: LNode): string => (typeof n.env === 'string' ? n.env : typeof n.env?.content === 'string' ? n.env.content : '');
const isEnv = (n: LNode | undefined, ...names: string[]) =>
  !!n && (n.type === 'environment' || n.type === 'mathenv') && names.includes(envName(n));
const isMacro = (n: LNode | undefined, ...names: string[]) => !!n && n.type === 'macro' && names.includes(n.content);
const hasArgs = (n: LNode) => !!n.args?.some((a) => a.openMark || a.content.length);
const mandatory = (n: LNode) => (n.args ?? []).filter((a) => a.openMark === '{');
const optional = (n: LNode) => (n.args ?? []).filter((a) => a.openMark === '[');
const isWordCs = (name: string) => /^[A-Za-z@]+$/.test(name);
const trivial = (n: LNode) => n.type === 'whitespace' || n.type === 'comment' || n.type === 'parbreak';

// ---------------------------------------------------------------------------
// Command tables

export const SIZE_CMDS: Record<string, SizeName> = {
  tiny: 'tiny',
  scriptsize: 'scriptsize',
  footnotesize: 'footnotesize',
  small: 'small',
  normalsize: 'normal',
  large: 'large',
  Large: 'Large',
  LARGE: 'LARGE',
  huge: 'huge',
  Huge: 'Huge',
};
const SIZE_LATEX: Record<SizeName, string> = {
  tiny: '\\tiny',
  scriptsize: '\\scriptsize',
  footnotesize: '\\footnotesize',
  small: '\\small',
  normal: '\\normalsize',
  large: '\\large',
  Large: '\\Large',
  LARGE: '\\LARGE',
  huge: '\\huge',
  Huge: '\\Huge',
};
const MARK_CMDS: Record<string, string> = {
  textbf: 'bold',
  textit: 'italic',
  emph: 'italic',
  textsl: 'italic',
  underline: 'underline',
  uline: 'underline',
  textsuperscript: 'superscript',
  textsubscript: 'subscript',
  sout: 'strike',
  PSstrike: 'strike',
};
const MARK_SWITCHES: Record<string, string> = { bf: 'bold', bfseries: 'bold', it: 'italic', itshape: 'italic', em: 'italic', sl: 'italic', slshape: 'italic' };
const PLAIN_SWITCHES = new Set(['normalfont', 'rm', 'upshape', 'mdseries', 'rmfamily', 'sffamily', 'sf']);
const TRANSPARENT_CMDS = new Set(['textrm', 'textnormal', 'textup', 'textmd', 'textsf', 'mbox', 'text', 'hbox']);
const DROP_CMDS = new Set([
  'noindent',
  'indent',
  'centering',
  'raggedright',
  'raggedleft',
  'relax',
  'protect',
  'leavevmode',
  'null',
  'ignorespaces',
  'unskip',
  'nobreak',
  'allowbreak',
  'nolinebreak',
  'strut',
  'frenchspacing',
  'sloppy',
  'hfil',
  'break',
  'pagebreak',
  'newpage',
  'clearpage',
]);
const HSPACE_CMDS = new Set(['hspace', 'hskip', 'quad', 'qquad', 'hfill', 'kern', 'enspace']);
const VSPACE_PT: Record<string, number> = { smallskip: 3, medskip: 6, bigskip: 12 };
const VSPACE_CMDS = new Set(['vspace', 'vskip', 'vfill', 'smallskip', 'medskip', 'bigskip', 'vfil']);
const SPACING_LENGTHS = /^\\(itemsep|parskip|parsep|topsep|partopsep|columnsep|baselineskip|abovedisplayskip|belowdisplayskip|abovecaptionskip|belowcaptionskip|leftmargini|labelsep|itemindent)$/;
const CITE_NATIVE = new Set(['citep', 'citet', 'cite']);
const CITE_ALL = new Set(['citep', 'citet', 'cite', 'citealp', 'citealt', 'citeauthor', 'citeyear', 'citeyearpar', 'parencite', 'textcite', 'nocite']);
const LIST_ENVS = new Set(['itemize', 'enumerate', 'description']);
const ALIGN_ENVS: Record<string, Align> = { center: 'center', flushleft: 'left', flushright: 'right' };
const BLOCK_ENVS: Record<string, Block['variant']> = { block: 'default', exampleblock: 'highlight', alertblock: 'alert' };
const SIMPLE_MATH = new Set(['equation', 'equation*', 'displaymath', 'math']);
const MULTILINE_MATH: Record<string, string> = { align: 'aligned', 'align*': 'aligned', gather: 'gathered', 'gather*': 'gathered', flalign: 'aligned', 'flalign*': 'aligned' };

/** Macro/environment signatures given to the parser (in addition to unified-latex's defaults). */
export const PARSER_MACROS: Record<string, string> = {
  textsuperscript: 'm',
  textsubscript: 'm',
  sout: 'm',
  PSstrike: 'm',
  textbf: 'm',
  textit: 'm',
  textsl: 'm',
  emph: 'm',
  underline: 'm',
  uline: 'm',
  texttt: 'm',
  textsc: 'm',
  textsf: 'm',
  textrm: 'm',
  textnormal: 'm',
  textup: 'm',
  textmd: 'm',
  mbox: 'm',
  inst: 'm',
  citep: 'o o m',
  citet: 'o o m',
  cite: 'o o m',
  citealp: 'o o m',
  citealt: 'o o m',
  citeauthor: 'o o m',
  citeyear: 'o o m',
  citeyearpar: 'o o m',
  nocite: 'm',
  caption: 'o m',
  captionof: 's m o m',
  label: 'm',
  ref: 'm',
  eqref: 'm',
  item: 'o',
  textcolor: 'o m m',
  color: 'o m',
  colorbox: 'o m m',
  setlength: 'm m',
  addtolength: 'm m',
  bibliography: 'm',
  footnote: 'o m',
};
export const PARSER_ENVS: Record<string, string> = {
  itemize: 'o',
  enumerate: 'o',
  description: 'o',
  acolumns: 'o',
};

// ---------------------------------------------------------------------------
// Conversion context and targets

interface FigScope {
  images: CaptionHolder[];
  pending?: RichDoc;
}
interface Ctx {
  size?: SizeName;
  marks: RichMark[];
  align: Align;
  widthCm: number; // estimated available width (for absolute image widths)
  fig?: FigScope;
  centered?: boolean;
}

const LEAVES = new Set(['text', 'inlineMath', 'citation', 'rawInline']);
const isContent = (n: RichNode) => n.type !== 'hardBreak' && (n.type !== 'text' || /\S/.test(n.text ?? ''));

/** Collects rich block nodes: paragraphs (inline nodes), lists, display math, figures. */
class RichFlow {
  blocks: RichNode[] = [];
  para: RichNode[] = [];
  inline(n: RichNode) {
    this.para.push(n);
  }
  parbreak() {
    if (this.para.some(isContent)) this.blocks.push({ type: 'paragraph', content: this.para });
    this.para = [];
  }
  block(n: RichNode) {
    this.parbreak();
    this.blocks.push(n);
  }
  paraEmpty() {
    return !this.para.some(isContent);
  }
  empty() {
    return !this.blocks.length && this.paraEmpty();
  }
  finish(): RichNode[] {
    this.parbreak();
    return this.blocks;
  }
}

type CaptionHolder = { caption?: RichDoc };

/** Where converted content goes: a block-level element list or the inside of a list item. */
interface Target {
  readonly inItem: boolean;
  flow(ctx: Ctx): RichFlow;
  paraEmpty(): boolean;
  parbreak(): void;
  element(el: Element, ctx: Ctx): CaptionHolder | null;
  flush(): void;
  lastImage(): CaptionHolder | null;
}

/** Block level: consecutive text/lists become one text element; everything else its own element. */
class Sink implements Target {
  readonly inItem = false;
  elements: Element[] = [];
  private run: RichFlow | null = null;
  private runBase?: SizeName;
  constructor(private conv: BodyConverter) {}
  flow(ctx: Ctx) {
    if (!this.run) {
      this.run = new RichFlow();
      this.runBase = ctx.size;
    }
    return this.run;
  }
  paraEmpty() {
    return !this.run || this.run.paraEmpty();
  }
  parbreak() {
    this.run?.parbreak();
  }
  element(el: Element) {
    this.flush();
    this.elements.push(el);
    return el.type === 'image' ? el : null;
  }
  flush() {
    if (!this.run) return;
    const el = this.conv.textElement(this.run.finish(), this.runBase);
    if (el) this.elements.push(el);
    this.run = null;
  }
  lastImage() {
    if (this.run && !this.run.empty()) return null;
    const last = this.elements[this.elements.length - 1];
    return last?.type === 'image' ? last : null;
  }
}

/** Inside a list item: images become figure nodes, equations display math, raw parts rawInline. */
class ItemTarget implements Target {
  readonly inItem = true;
  constructor(
    readonly fl: RichFlow,
    private conv: BodyConverter,
  ) {}
  flow() {
    return this.fl;
  }
  paraEmpty() {
    return this.fl.paraEmpty();
  }
  parbreak() {
    this.fl.parbreak();
  }
  element(el: Element, ctx: Ctx): CaptionHolder | null {
    if (el.type === 'image') {
      const attrs: Record<string, any> = { asset: el.asset, widthPct: el.widthPct, align: el.align };
      if (el.caption) attrs.caption = el.caption;
      this.fl.block({ type: 'figure', attrs });
      return attrs;
    }
    if (el.type === 'equation') this.fl.block({ type: 'displayMath', attrs: { latex: el.latex, numbered: el.numbered, ...(el.size ? { size: el.size } : {}) } });
    else if (el.type === 'raw') this.fl.inline(this.conv.rawLeaf(el.latex, ctx));
    return null;
  }
  flush() {}
  lastImage() {
    const last = this.fl.blocks[this.fl.blocks.length - 1];
    return this.fl.paraEmpty() && last?.type === 'figure' ? (last.attrs as CaptionHolder) : null;
  }
}

// ---------------------------------------------------------------------------

export interface BodyEnv {
  parse(src: string): LNode[];
  colors: ColorTable;
  textMacros: Map<string, string>;
  /** Font scale of the poster (1 em at \normalsize = SIZE_PT.normal × scale pt). */
  scale: number;
  posterWidthCm: number;
  /** Resolve an \includegraphics file name to an asset name (registering the copy), or null. */
  image(file: string): string | null;
  /** Rewrite file references in raw LaTeX (graphics → asset names). */
  rewriteRaw(latex: string): string;
}

/** Shared conversion statistics (one per import). */
export class Stats {
  warnings = new Set<string>();
  tweaks = 0;
  bibNames: string[] = [];
  citeCounts: Record<string, number> = {};
  /** The poster's columns env had [onlytextwidth] (no outer margins: leftover width is only between columns). */
  onlyTextWidth = false;
}

export class BodyConverter {
  constructor(
    private env: BodyEnv,
    private src: string,
    readonly stats: Stats,
  ) {}

  private warn(s: string) {
    this.stats.warnings.add(s);
  }
  private start(n: LNode) {
    return n.position?.start.offset ?? 0;
  }
  /** End offset of a node, including the arguments of a macro. */
  private end(n: LNode): number {
    if (n.type !== 'macro' || !n.args || !n.position) return n.position?.end.offset ?? 0;
    let pos = n.position.end.offset;
    for (const a of n.args) {
      const last = a.content[a.content.length - 1];
      if (!a.openMark) {
        if (last?.position) pos = Math.max(pos, last.position.end.offset);
        continue;
      }
      const p = skipSpace(this.src, pos);
      if (this.src.startsWith(a.openMark, p)) {
        const e = a.openMark === '{' ? matchGroup(this.src, p) : matchDelim(this.src, p, a.openMark, a.closeMark);
        if (e > 0) {
          pos = e;
          continue;
        }
      }
      if (last?.position) pos = Math.max(pos, last.position.end.offset + a.closeMark.length);
    }
    return pos;
  }
  private source(n: LNode) {
    return this.src.slice(this.start(n), this.end(n));
  }
  /** Source text of an argument's content. */
  private argText(a: LArg | undefined): string {
    if (!a || !a.content.length) return '';
    const first = a.content.find((x) => x.position);
    const last = [...a.content].reverse().find((x) => x.position);
    if (!first || !last) return '';
    return this.src.slice(this.start(first), this.end(last)).trim();
  }
  /** A length in em of the body font (what a spacer's \vspace{…em} means), given the current size. */
  private bodyEm(spec: string, ctx: Ctx): number | null {
    const cur = SIZE_PT[ctx.size ?? 'normal'][0];
    const em = lengthToEm(spec, cur * this.env.scale); // in em of the current font
    return em === null ? null : (em * cur) / SIZE_PT.normal[0];
  }

  private marks(ctx: Ctx, extra?: RichMark): { marks?: RichMark[] } {
    const m = [...ctx.marks];
    if (extra) m.push(extra);
    if (ctx.size) m.push({ type: 'size', attrs: { size: ctx.size } });
    return m.length ? { marks: m } : {};
  }
  private withMark(ctx: Ctx, mark: RichMark): Ctx {
    return { ...ctx, marks: [...ctx.marks.filter((m) => m.type !== mark.type), mark] };
  }
  private text(s: string, ctx: Ctx, t: Target) {
    if (!s) return;
    if (ctx.centered && /\S/.test(s)) this.warn('Centred text (center environment) is shown left-aligned; only images keep their alignment.');
    t.flow(ctx).inline({ type: 'text', text: s, ...this.marks(ctx) });
  }
  rawLeaf(latex: string, ctx: Ctx): RichNode {
    return { type: 'rawInline', attrs: { latex }, ...this.marks(ctx) };
  }
  private rawInline(latex: string, ctx: Ctx, t: Target) {
    t.flow(ctx).inline(this.rawLeaf(this.env.rewriteRaw(latex), ctx));
  }
  private raw(latex: string, note: string, ctx: Ctx, t: Target) {
    const el: Element = { id: newId(), type: 'raw', latex: this.env.rewriteRaw(latex), note, ...(ctx.size ? { size: ctx.size } : {}) };
    t.element(el, ctx);
  }

  // -------------------------------------------------------------------------
  // Walking

  /** Walk a node list; returns the context at the end (size switches persist to the end of the list). */
  private walk(nodes: LNode[], ctx: Ctx, t: Target): Ctx {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      switch (n.type) {
        case 'whitespace':
          if (!t.paraEmpty()) this.text(' ', ctx, t);
          break;
        case 'parbreak':
          t.parbreak();
          break;
        case 'comment':
          if (n.leadingWhitespace && !t.paraEmpty()) this.text(' ', ctx, t);
          if (nodes[i + 1]?.type === 'whitespace') i++;
          break;
        case 'string':
          this.text(String(n.content).replace(/~/g, '\u00a0'), ctx, t);
          break;
        case 'inlinemath':
          t.flow(ctx).inline({ type: 'inlineMath', attrs: { latex: this.mathInner(n) }, ...this.marks(ctx) });
          break;
        case 'displaymath':
        case 'mathenv':
          this.equation(n, ctx, t);
          break;
        case 'environment':
          this.environment(n, ctx, t);
          break;
        case 'group':
          this.scoped(n.content ?? [], ctx, ctx, t);
          break;
        case 'macro': {
          const r = this.macro(nodes, i, ctx, t);
          i = r.next - 1;
          if (r.ctx) ctx = r.ctx;
          break;
        }
        case 'verb':
          this.rawInline(this.source(n), ctx, t);
          break;
        default:
          if (n.position) this.raw(this.source(n), `Unsupported: ${n.type}${envName(n) ? ' ' + envName(n) : ''}`, ctx, t);
      }
    }
    return ctx;
  }

  /**
   * A scope (group or size environment). At block level a size change between paragraphs
   * starts a new text element, so whole-element sizes stay element sizes.
   */
  private scoped(nodes: LNode[], inner: Ctx, outer: Ctx, t: Target) {
    if (!t.inItem && inner.size !== outer.size && t.paraEmpty()) t.flush();
    const end = this.walk(nodes, inner, t);
    if (!t.inItem && end.size !== outer.size && t.paraEmpty()) t.flush();
  }

  /** Index of the first node at or after `from` that starts at/after the source offset. */
  private skipTo(nodes: LNode[], from: number, offset: number) {
    let j = from;
    while (j < nodes.length && this.start(nodes[j]) < offset) j++;
    return j;
  }

  /** Source of an unknown macro, absorbing following {..}/[..] groups TeX would read as arguments. */
  private rawSpan(nodes: LNode[], i: number): { latex: string; next: number } {
    const n = nodes[i];
    let end = this.end(n);
    let j = i + 1;
    if (!hasArgs(n) && isWordCs(n.content)) {
      for (;;) {
        let k = j;
        while (nodes[k]?.type === 'whitespace') k++;
        const m = nodes[k];
        if (m?.type === 'group') {
          end = this.end(m);
          j = k + 1;
        } else if (k === j && m?.type === 'string' && String(m.content).startsWith('[')) {
          const e = matchDelim(this.src, this.start(m), '[', ']');
          if (e < 0) break;
          end = e;
          j = this.skipTo(nodes, k, e);
        } else break;
      }
    }
    let latex = this.src.slice(this.start(n), end);
    if (/\\[A-Za-z@]+$/.test(latex)) {
      // TeX drops the space after a control word; keep it from gluing to the next letter
      latex += '{}';
      if (nodes[j]?.type === 'whitespace') j++;
    }
    return { latex, next: j };
  }

  private macro(nodes: LNode[], i: number, ctx: Ctx, t: Target): { next: number; ctx?: Ctx } {
    const n = nodes[i];
    const name: string = n.content;
    const args = mandatory(n);
    // Control words without arguments swallow the following space.
    const after = !hasArgs(n) && isWordCs(name) && nodes[i + 1]?.type === 'whitespace' ? i + 2 : i + 1;
    const unknown = () => {
      const r = this.rawSpan(nodes, i);
      this.rawInline(r.latex, ctx, t);
      return { next: r.next };
    };

    if (name in SIZE_CMDS) {
      const size = SIZE_CMDS[name];
      if (!t.inItem && size !== ctx.size && t.paraEmpty()) t.flush();
      return { next: after, ctx: { ...ctx, size } };
    }
    if (name in MARK_SWITCHES) return { next: after, ctx: this.withMark(ctx, { type: MARK_SWITCHES[name] }) };
    if (PLAIN_SWITCHES.has(name)) return { next: after, ctx: { ...ctx, marks: ctx.marks.filter((m) => m.type !== 'bold' && m.type !== 'italic') } };
    if (name in MARK_CMDS && args.length) {
      this.walk(args[0].content, this.withMark(ctx, { type: MARK_CMDS[name] }), t);
      return { next: i + 1 };
    }
    if (TRANSPARENT_CMDS.has(name) && args.length) {
      this.walk(args[args.length - 1].content, ctx, t);
      return { next: i + 1 };
    }
    if (name === 'textcolor' && args.length >= 2) {
      const color = this.color(n, args[0]);
      if (!color) return unknown();
      this.walk(args[1].content, this.withMark(ctx, { type: 'textStyle', attrs: { color } }), t);
      return { next: i + 1 };
    }
    if (name === 'color' && args.length) {
      const color = this.color(n, args[0]);
      if (!color) return unknown();
      return { next: i + 1, ctx: this.withMark(ctx, { type: 'textStyle', attrs: { color } }) };
    }
    // user macros with a plain-text body (\newcommand{\fbdur}{5.7 }) are expanded
    if (this.env.textMacros.has(name) && !hasArgs(n)) {
      this.text(this.env.textMacros.get(name)!.replace(/~/g, ' '), ctx, t);
      return { next: after };
    }
    if (name in ACCENTS && !hasArgs(n)) return this.accent(nodes, i, ctx, t);
    if (name in SYMBOLS && !hasArgs(n)) {
      this.text(SYMBOLS[name], ctx, t);
      return { next: isWordCs(name) ? after : i + 1 };
    }
    if (name === '\\' || name === 'newline' || name === 'linebreak') {
      if (!t.paraEmpty()) t.flow(ctx).inline({ type: 'hardBreak' });
      return { next: i + 1 };
    }
    if (name === 'par') {
      t.parbreak();
      return { next: after };
    }
    if (DROP_CMDS.has(name)) return { next: after };
    if (name === 'maketitle' || name === 'titlepage') {
      this.warn('\\maketitle in the poster body was dropped: the poster header shows the title.');
      return { next: after };
    }
    if (HSPACE_CMDS.has(name)) {
      if (t.paraEmpty() && name !== 'kern' && name !== 'hskip') {
        this.stats.tweaks++;
        return { next: after };
      }
      if (name === 'quad' || name === 'qquad' || name === 'enspace') {
        this.text(SYMBOLS[name], ctx, t);
        return { next: after };
      }
      if (name === 'hskip' || name === 'kern') return this.glue(nodes, i, ctx, t, false);
      return unknown();
    }
    if (VSPACE_CMDS.has(name)) return this.glue(nodes, i, ctx, t, true);
    if (name === 'setlength' || name === 'addtolength') {
      if (SPACING_LENGTHS.test(this.argText(args[0]))) {
        this.stats.tweaks++;
        return { next: after };
      }
      return unknown();
    }
    if (name === 'includegraphics') return { next: this.images(nodes, i, ctx, t) };
    if ((name === 'caption' || name === 'captionof') && args.length) {
      const text = this.caption(args[args.length - 1].content);
      if (!text) return { next: i + 1 };
      if (ctx.fig) {
        const img = ctx.fig.images[ctx.fig.images.length - 1];
        if (img) img.caption = text;
        else ctx.fig.pending = text;
        return { next: i + 1 };
      }
      const img = t.lastImage();
      if (!img) return unknown();
      img.caption = text;
      return { next: i + 1 };
    }
    if (name === 'label' && ctx.fig) {
      this.warn('Figure labels were dropped; \\ref to them will show "??".');
      return { next: i + 1 };
    }
    if (CITE_ALL.has(name)) {
      const keyArg = args[args.length - 1];
      const notes = optional(n).some((a) => a.content.length) || n.args?.some((a) => !a.openMark && a.content.length);
      this.stats.citeCounts[name] = (this.stats.citeCounts[name] ?? 0) + 1;
      if (!CITE_NATIVE.has(name) || notes || !keyArg) return unknown();
      const keys = this.argText(keyArg)
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      if (keys.length) t.flow(ctx).inline({ type: 'citation', attrs: { keys }, ...this.marks(ctx) });
      return { next: i + 1 };
    }
    if (name === 'url' && args.length) {
      const href = this.argText(args[0]);
      if (/[%#\\{}]/.test(href)) return unknown();
      this.text(href, this.withMark(ctx, { type: 'link', attrs: { href } }), t);
      return { next: i + 1 };
    }
    if (name === 'href' && args.length >= 2) {
      const href = this.argText(args[0]);
      if (/[%#\\{}]/.test(href)) return unknown();
      this.walk(args[1].content, this.withMark(ctx, { type: 'link', attrs: { href } }), t);
      return { next: i + 1 };
    }
    if ((name === 'bibliography' || name === 'printbibliography') && !t.inItem) {
      if (name === 'bibliography') this.stats.bibNames.push(...this.argText(args[0]).split(',').map((s) => s.trim()).filter(Boolean));
      else this.warn('biblatex is not supported: \\printbibliography was replaced by a natbib reference list.');
      t.element({ id: newId(), type: 'references', ...(ctx.size ? { size: ctx.size } : {}) }, ctx);
      return { next: name === 'printbibliography' ? this.rawSpan(nodes, i).next : i + 1 };
    }
    return unknown();
  }

  /** \hspace-like and \vspace-like commands. Positive vertical space ≥ 0.5em becomes a spacer. */
  private glue(nodes: LNode[], i: number, ctx: Ctx, t: Target, vertical: boolean): { next: number } {
    const n = nodes[i];
    const name: string = n.content;
    let spec = '';
    let next = i + 1;
    if (name === 'vspace' || name === 'hspace') spec = this.argText(mandatory(n)[0]);
    else if (name === 'vskip' || name === 'hskip' || name === 'kern') {
      // \vskip 1em plus 1fil: the length is plain text after the command
      const from = this.end(n);
      const m = /^\s*[-+]?\s*(\d*\.?\d+)\s*(pt|bp|mm|cm|in|pc|em|ex|\\baselineskip)(\s*plus\s*[-+]?\d*\.?\d*\s*(fil+|pt|em|ex|cm|mm))?(\s*minus\s*[-+]?\d*\.?\d+\s*(pt|em|ex|cm|mm))?/.exec(
        this.src.slice(from, from + 120),
      );
      if (m) {
        spec = m[0];
        next = this.skipTo(nodes, i + 1, from + m[0].length);
      }
    } else if (name in VSPACE_PT) spec = `${VSPACE_PT[name]}pt`;
    if (!vertical) {
      this.rawInline(this.src.slice(this.start(n), next < nodes.length ? this.start(nodes[next]) : this.end(n)).trimEnd(), ctx, t);
      return { next };
    }
    const em = this.bodyEm(spec, ctx);
    if (!t.inItem && em !== null && em >= 0.5) t.element({ id: newId(), type: 'spacer', height: Math.round(em * 100) / 100 }, ctx);
    else this.stats.tweaks++;
    if (next === i + 1 && !hasArgs(n) && nodes[next]?.type === 'whitespace') next++;
    return { next };
  }

  private accent(nodes: LNode[], i: number, ctx: Ctx, t: Target): { next: number } {
    const acc: string = nodes[i].content;
    let j = i + 1;
    if (isWordCs(acc)) while (nodes[j]?.type === 'whitespace') j++;
    const m = nodes[j];
    if (m?.type === 'group') {
      const inner = (m.content ?? []) as LNode[];
      const base = inner.length === 1 && inner[0].type === 'string' ? String(inner[0].content) : inner.length === 1 && isMacro(inner[0], 'i', 'j') ? '\\' + inner[0].content : '';
      if (base) {
        this.text(applyAccent(acc, base), ctx, t);
        return { next: j + 1 };
      }
    } else if (m?.type === 'string') {
      const s = String(m.content);
      this.text(applyAccent(acc, s[0]) + s.slice(1), ctx, t);
      return { next: j + 1 };
    } else if (isMacro(m, 'i', 'j')) {
      this.text(applyAccent(acc, '\\' + m!.content), ctx, t);
      return { next: j + 1 };
    }
    const r = this.rawSpan(nodes, i);
    this.rawInline(r.latex, ctx, t);
    return { next: r.next };
  }

  private color(n: LNode, nameArg: LArg): string | null {
    const model = this.argText(optional(n)[0]);
    const spec = this.argText(nameArg);
    return model ? ColorTable.convert(model, spec) : this.env.colors.resolve(spec);
  }

  private mathInner(n: LNode): string {
    const s = this.src.slice(this.start(n), this.end(n));
    if (s.startsWith('$$')) return s.slice(2, -2).trim();
    if (s.startsWith('$')) return s.slice(1, -1).trim();
    if (s.startsWith('\\(') || s.startsWith('\\[')) return s.slice(2, -2).trim();
    return s
      .replace(/^\\begin\s*\{[^}]*\}/, '')
      .replace(/\\end\s*\{[^}]*\}\s*$/, '')
      .trim();
  }

  // -------------------------------------------------------------------------
  // Block-level constructs

  private equation(n: LNode, ctx: Ctx, t: Target) {
    const name = n.type === 'displaymath' ? 'displaymath' : envName(n);
    let latex = dedent(this.mathInner(n));
    let numbered = name === 'equation';
    if (!SIMPLE_MATH.has(name)) {
      const inner = MULTILINE_MATH[name];
      if (!inner || /\\label\b/.test(latex)) {
        this.raw(this.source(n), `Unsupported equation environment: ${name}`, ctx, t);
        return;
      }
      latex = `\\begin{${inner}}\n${latex.replace(/\\(nonumber|notag)\b/g, '')}\n\\end{${inner}}`;
      numbered = !name.endsWith('*');
    }
    t.element({ id: newId(), type: 'equation', latex, numbered, ...(ctx.size ? { size: ctx.size } : {}) }, ctx);
  }

  private environment(n: LNode, ctx: Ctx, t: Target) {
    const name = envName(n);
    const content = (n.content ?? []) as LNode[];
    if (LIST_ENVS.has(name)) return this.list(n, ctx, t);
    if (name in SIZE_CMDS) return this.scoped(content, { ...ctx, size: SIZE_CMDS[name] }, ctx, t);
    if (name in ALIGN_ENVS) {
      const inner = { ...ctx, align: ALIGN_ENVS[name], centered: name === 'center' };
      t.parbreak();
      if (t.inItem) this.scoped(content, inner, ctx, t);
      else {
        // Transparent, except when everything inside stays raw: then keep the alignment too.
        const sub = new Sink(this);
        this.walk(content, inner, sub);
        sub.flush();
        if (sub.elements.length && sub.elements.every((e) => e.type === 'raw')) {
          const notes = [...new Set(sub.elements.map((e) => (e.type === 'raw' ? e.note : '')))].join('; ');
          return this.raw(this.source(n), `${notes} (in ${name})`, ctx, t);
        }
        for (const el of sub.elements) {
          const holder = t.element(el, ctx);
          if (holder && ctx.fig) ctx.fig.images.push(holder);
        }
      }
      t.parbreak();
      return;
    }
    if (SIMPLE_MATH.has(name) || name in MULTILINE_MATH) return this.equation(n, ctx, t);
    if ((name === 'figure' || name === 'figure*') && !t.inItem) return this.figure(n, ctx, t);
    if ((name === 'columns' || name === 'acolumns') && !t.inItem) return this.split(n, ctx, t);
    if ((name === 'multicols' || name === 'multicols*') && !t.inItem) return this.flow(n, ctx, t);
    this.raw(this.source(n), `Unsupported environment: ${name}`, ctx, t);
  }

  private list(n: LNode, ctx: Ctx, t: Target) {
    const name = envName(n);
    type Part = { nodes: LNode[]; ctx: Ctx };
    const items: { label?: LArg; parts: Part[] }[] = [];
    const before: Part[] = [];
    const add = (node: LNode, c: Ctx) => {
      const parts = items.length ? items[items.length - 1].parts : before;
      const last = parts[parts.length - 1];
      if (last && last.ctx === c) last.nodes.push(node);
      else parts.push({ nodes: [node], ctx: c });
    };
    const containsItem = (m: LNode): boolean =>
      (m.type === 'group' || (m.type === 'environment' && envName(m) in SIZE_CMDS)) && ((m.content ?? []) as LNode[]).some((x) => isMacro(x, 'item') || containsItem(x));
    // Flatten size wrappers around \item (e.g. \begin{itemize}\begin{large}\item …): their size applies to the items.
    const visit = (nodes: LNode[], c0: Ctx) => {
      let c = c0;
      for (const m of nodes) {
        if (isMacro(m, 'item')) {
          const label = optional(m)[0];
          items.push({ label: label?.content.length ? label : undefined, parts: [] });
        } else if (m.type === 'macro' && m.content in SIZE_CMDS && !hasArgs(m)) c = { ...c, size: SIZE_CMDS[m.content] };
        else if (containsItem(m)) visit(m.content, m.type === 'environment' ? { ...c, size: SIZE_CMDS[envName(m)] } : c);
        else add(m, c);
      }
    };
    visit((n.content ?? []) as LNode[], ctx);

    // Content before the first \item (usually \setlength{\itemsep}…): handled at the outer level.
    for (const p of before) this.walk(p.nodes, p.ctx, t);
    if (!items.length) return;
    if (name !== 'description' && items.some((it) => it.label)) this.warn('Custom \\item labels were turned into text at the start of the item.');

    const listItems = items.map((it) => {
      const fl = new RichFlow();
      const target = new ItemTarget(fl, this);
      if (it.label) {
        const lc = name === 'description' ? this.withMark(it.parts[0]?.ctx ?? ctx, { type: 'bold' }) : (it.parts[0]?.ctx ?? ctx);
        this.walk(it.label.content, lc, target);
        this.text(' ', it.parts[0]?.ctx ?? ctx, target);
      }
      for (const p of it.parts) this.walk(p.nodes, p.ctx, target);
      const content = fl.finish();
      if (content[0]?.type !== 'paragraph') content.unshift({ type: 'paragraph' });
      return { type: 'listItem', content } as RichNode;
    });
    t.flow(ctx).block({ type: name === 'enumerate' ? 'orderedList' : 'bulletList', content: listItems });
  }

  /** One or more \includegraphics. Several in one line (separated by spaces/\hfill) become a side-by-side split. */
  private images(nodes: LNode[], i: number, ctx: Ctx, t: Target): number {
    const run = [i];
    let j = i + 1;
    if (!t.inItem && t.paraEmpty()) {
      for (let k = j; k < nodes.length; k++) {
        const m = nodes[k];
        if (m.type === 'whitespace' || m.type === 'comment' || (m.type === 'string' && /^~+$/.test(m.content)) || isMacro(m, 'hfill', 'hspace', 'quad', 'qquad', ',', ' ', 'enspace')) continue;
        if (isMacro(m, 'includegraphics')) {
          run.push(k);
          j = k + 1;
          continue;
        }
        break;
      }
    }
    const els = run.map((k) => this.image(nodes[k], ctx));
    const fracs = els.map((e) => (e.type === 'image' ? e.widthPct / 100 : 0));
    const sum = fracs.reduce((a, b) => a + b, 0);
    if (run.length > 1 && els.every((e) => e.type === 'image') && sum <= 1.1) {
      const images = els.map((e) => ({ ...(e as ImageElement), widthPct: 100 }));
      t.element(
        {
          id: newId(),
          type: 'split',
          valign: 'center',
          matchHeights: false,
          columns: images.map((img, k) => ({ id: newId('c'), ratio: round(fracs[k] / sum, 3), content: [img] })),
        },
        ctx,
      );
      if (ctx.fig) ctx.fig.images.push(images[images.length - 1]); // a figure caption goes below the row
      return j;
    }
    for (const el of els) {
      const holder = t.element(el, ctx);
      if (holder && ctx.fig) ctx.fig.images.push(holder);
    }
    return run.length > 1 ? j : i + 1;
  }

  private image(n: LNode, ctx: Ctx): Element {
    const opts = parseKeyVals(this.argText(optional(n)[0]));
    const file = this.argText(mandatory(n)[0]);
    if (['angle', 'trim', 'viewport', 'clip', 'page', 'origin', 'bb'].some((k) => k in opts)) {
      return { id: newId(), type: 'raw', latex: this.env.rewriteRaw(this.source(n)), note: 'Image with cropping/rotation' };
    }
    const asset = this.env.image(file);
    if (!asset) this.warn(`Image not found in the upload: ${file} (left as an empty image).`);
    let pct = 100;
    const w = opts.width ? parseWidth(opts.width) : null;
    if (w && 'frac' in w) pct = w.frac * 100;
    else if (w && 'cm' in w) pct = (w.cm / Math.max(1, ctx.widthCm)) * 100;
    else if (opts.width || opts.height || opts.totalheight || opts.scale) this.warn(`Image size of ${file} was approximated (only widths relative to the line width are kept exactly).`);
    return { id: newId(), type: 'image', asset: asset ?? '', widthPct: round(pct, 1), align: ctx.align, flexible: true };
  }

  private figure(n: LNode, ctx: Ctx, t: Target) {
    const fig: FigScope = { images: [] };
    const sub = new Sink(this);
    this.walk((n.content ?? []) as LNode[], { ...ctx, align: 'center', fig }, sub);
    sub.flush();
    if (fig.pending) {
      if (!fig.images.length) return this.raw(this.source(n), 'Figure without a supported image', ctx, t);
      fig.images[0].caption = fig.pending;
    }
    for (const el of sub.elements) t.element(el, ctx);
  }

  private split(n: LNode, ctx: Ctx, t: Target) {
    const content = (n.content ?? []) as LNode[];
    const cols = content.filter((m) => isEnv(m, 'column'));
    const stray = content.filter((m) => !isEnv(m, 'column') && !trivial(m) && !isMacro(m, 'hfill', 'hspace', 'vspace'));
    if (!cols.length || stray.length) return this.raw(this.source(n), 'Columns with content outside \\begin{column}', ctx, t);
    const opt = this.argText(optional(n)[0]);
    const widths = cols.map((c) => this.columnWidth(c, ctx.widthCm) ?? 1 / cols.length);
    const sum = widths.reduce((a, b) => a + b, 0) || 1;
    const columns = cols.map((c, k) => {
      const sink = new Sink(this);
      this.walk((c.content ?? []) as LNode[], { ...ctx, widthCm: ctx.widthCm * widths[k], align: 'center', fig: undefined }, sink);
      sink.flush();
      return { id: newId('c'), ratio: round(widths[k] / sum, 3), content: sink.elements };
    });
    const matchHeights = columns.every((c) => c.content.length === 1 && c.content[0].type === 'image');
    t.element({ id: newId(), type: 'split', columns, valign: /\b[tT]\b/.test(opt) ? 'top' : 'center', matchHeights }, ctx);
  }

  private flow(n: LNode, ctx: Ctx, t: Target) {
    const count = parseInt(this.argText(mandatory(n)[0]), 10);
    if (!(count >= 2) || optional(n).some((a) => a.content.length)) return this.raw(this.source(n), 'multicols with a heading', ctx, t);
    const sink = new Sink(this);
    this.walk((n.content ?? []) as LNode[], { ...ctx, widthCm: ctx.widthCm / count, fig: undefined }, sink);
    sink.flush();
    t.element({ id: newId(), type: 'flow', count, content: sink.elements }, ctx);
  }

  /** Width of a beamer column as a fraction of the line width. */
  private columnWidth(c: LNode, lineCm: number): number | null {
    const args = mandatory(c);
    const w = parseWidth(this.argText(args[args.length - 1]));
    if (!w) return null;
    return 'frac' in w ? w.frac : w.cm / Math.max(1, lineCm);
  }

  // -------------------------------------------------------------------------
  // Text elements

  /** Turn collected rich blocks into a text element: element size, cleaned paragraphs, baked raw marks. */
  textElement(blocks: RichNode[], runBase?: SizeName): Element | null {
    if (!blocks.length) return null;
    const leaves: RichNode[] = [];
    const maths: RichNode[] = [];
    for (const b of blocks)
      walkRich(b, (x) => {
        if (LEAVES.has(x.type) && (x.type !== 'text' || /\S/.test(x.text ?? ''))) leaves.push(x);
        if (x.type === 'displayMath') maths.push(x);
      });
    const sizeOf = (x: RichNode) => x.marks?.find((m) => m.type === 'size')?.attrs?.size as SizeName | undefined;
    const sizes = leaves.map(sizeOf);
    let base: SizeName | undefined;
    if (leaves.length && sizes.every(Boolean)) {
      const uniq = new Set(sizes);
      if (uniq.size === 1) base = sizes[0];
      else if (runBase && uniq.has(runBase)) base = runBase;
      else {
        const weight = new Map<SizeName, number>();
        leaves.forEach((x, k) => weight.set(sizes[k]!, (weight.get(sizes[k]!) ?? 0) + (x.text?.length ?? 3)));
        base = [...weight.entries()].sort((a, b) => b[1] - a[1])[0][0];
      }
    }
    for (const b of blocks) {
      walkRich(b, (x) => {
        if (x.marks && base) x.marks = x.marks.filter((m) => !(m.type === 'size' && m.attrs?.size === base));
        if (x.type === 'displayMath' && base && x.attrs?.size === base) delete x.attrs.size;
        if (x.type === 'rawInline' && x.marks?.length) {
          x.attrs = { latex: bakeMarks(x.attrs?.latex ?? '', x.marks) };
          delete x.marks;
        }
        if (x.marks && !x.marks.length) delete x.marks;
      });
    }
    const content = cleanBlocks(blocks);
    if (!content.length) return null;
    return { id: newId(), type: 'text', doc: { type: 'doc', content }, ...(base ? { size: base } : {}) };
  }

  /** A caption: the rich inline content of some nodes as one paragraph (breaks become spaces). */
  caption(nodes: LNode[]): RichDoc | undefined {
    const tweaks = this.stats.tweaks;
    const fl = new RichFlow();
    this.walk(nodes, { marks: [], align: 'center', widthCm: 50 }, new ItemTarget(fl, this));
    this.stats.tweaks = tweaks;
    const space: RichNode = { type: 'text', text: ' ' };
    const flat = (blocks: RichNode[]): RichNode[] =>
      blocks.flatMap((b, k) => {
        const sep = k ? [space] : [];
        if (b.type === 'paragraph') return [...sep, ...(b.content ?? []).map((n) => (n.type === 'hardBreak' ? space : n))];
        if (b.type === 'displayMath') return [...sep, { type: 'inlineMath', attrs: { latex: b.attrs?.latex ?? '' } }];
        return b.content ? [...sep, ...flat(b.content)] : [];
      });
    // One space between words, none at the ends; neighbours with the same marks merged.
    const out: RichNode[] = [];
    for (const n of flat(cleanBlocks(fl.finish()))) {
      const prev = out[out.length - 1];
      if (n.type === 'text' && prev?.type === 'text' && JSON.stringify(prev.marks ?? []) === JSON.stringify(n.marks ?? []))
        out[out.length - 1] = { ...prev, text: prev.text! + n.text };
      else out.push(n.type === 'text' ? { ...n } : n);
    }
    for (const n of out) if (n.type === 'text') n.text = n.text!.replace(/\s+/g, ' ');
    if (out[0]?.type === 'text') out[0].text = out[0].text!.trimStart();
    const last = out[out.length - 1];
    if (last?.type === 'text') last.text = last.text!.trimEnd();
    const content = out.filter((n) => n.type !== 'text' || n.text);
    const doc: RichDoc = { type: 'doc', content: [{ type: 'paragraph', content }] };
    return hasCaption(doc) ? doc : undefined;
  }

  /** Plain text (with $math$ and \n for \\) of some nodes: titles, author names. */
  plain(nodes: LNode[]): string {
    const tweaks = this.stats.tweaks;
    const fl = new RichFlow();
    this.walk(nodes, { marks: [], align: 'center', widthCm: 50 }, new ItemTarget(fl, this));
    this.stats.tweaks = tweaks;
    return richPlain(cleanBlocks(fl.finish()))
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim();
  }

  // -------------------------------------------------------------------------
  // Poster structure

  /** The poster body (content of the document environment) → columns of blocks. */
  convertDocument(docNodes: LNode[]): Column[] {
    const W = this.env.posterWidthCm;
    const base: Ctx = { marks: [], align: 'center', widthCm: W };
    const frames = docNodes.filter((m) => isEnv(m, 'frame'));
    let content = docNodes;
    const extraBlocks: Block[] = [];
    const rawBlock = (latex: string, note: string): Block => ({
      id: newId('b'),
      title: '',
      variant: 'plain',
      content: [{ id: newId(), type: 'raw', latex: this.env.rewriteRaw(latex), note }],
    });
    if (frames.length) {
      content = (frames[0].content ?? []) as LNode[];
      const frameTitle = this.argText(mandatory(frames[0])[0]);
      if (frameTitle) this.warn(`The frame title "${frameTitle}" was dropped (posters show the title in the header).`);
      for (const f of frames.slice(1)) {
        this.warn('The document has more than one frame; extra frames were imported as raw LaTeX at the end of the last column.');
        extraBlocks.push(rawBlock(this.source(f), 'Additional frame'));
      }
      // Never drop anything: material outside the frame is kept (raw) at the end.
      const outside = docNodes.filter((m) => !isEnv(m, 'frame') && !trivial(m));
      if (outside.length) {
        this.warn('Content outside \\begin{frame} was kept as raw LaTeX at the end of the last column.');
        extraBlocks.push(rawBlock(outside.map((m) => this.source(m)).join('\n'), 'Content outside the frame'));
      }
    }
    const rows = content.filter((m) => isEnv(m, 'columns', 'acolumns'));
    if (!rows.length) {
      const blocks = this.columnBlocks(content, base);
      return [{ id: newId('col'), width: 1, blocks: [...blocks, ...extraBlocks] }];
    }
    const firstIdx = content.indexOf(rows[0]);
    const lastIdx = content.indexOf(rows[rows.length - 1]);
    const head = this.columnBlocks(content.slice(0, firstIdx), base);
    const tail = this.columnBlocks(content.slice(lastIdx + 1), base);
    const between = content.slice(firstIdx + 1, lastIdx).filter((m) => !rows.includes(m));
    if (between.some((m) => !trivial(m))) tail.unshift(...this.columnBlocks(between, base));

    const columns = this.posterColumns(rows[0], base);
    this.stats.onlyTextWidth = /onlytextwidth/.test(this.argText(optional(rows[0])[0]));
    if (rows.length > 1) {
      this.warn('The poster has several rows of columns; they were merged into one row.');
      const centers = (cols: Column[]) => {
        let x = 0;
        return cols.map((c) => ((x += c.width), x - c.width / 2));
      };
      const target = centers(columns);
      for (const row of rows.slice(1)) {
        const cols = this.posterColumns(row, base);
        centers(cols).forEach((cx, k) => {
          let best = 0;
          target.forEach((tx, ti) => Math.abs(tx - cx) < Math.abs(target[best] - cx) && (best = ti));
          columns[best].blocks.push(...cols[k].blocks);
        });
      }
    }
    if (!columns.length) columns.push({ id: newId('col'), width: 1, blocks: [] });
    if (head.length) {
      this.warn('Content above the columns was placed at the top of the first column.');
      columns[0].blocks.unshift(...head);
    }
    if (tail.length) {
      this.warn('Content below the columns was placed at the bottom of the last column.');
      columns[columns.length - 1].blocks.push(...tail);
    }
    columns[columns.length - 1].blocks.push(...extraBlocks);
    return columns;
  }

  private posterColumns(row: LNode, ctx: Ctx): Column[] {
    const content = (row.content ?? []) as LNode[];
    const out: Column[] = [];
    let stray: LNode[] = [];
    for (const m of content) {
      if (!isEnv(m, 'column')) {
        stray.push(m);
        continue;
      }
      const width = this.columnWidth(m, this.env.posterWidthCm) ?? 0.3;
      const col: Column = { id: newId('col'), width, blocks: [] };
      if (stray.some((x) => !trivial(x))) col.blocks.push(...this.columnBlocks(stray, ctx));
      stray = [];
      col.blocks.push(...this.columnBlocks((m.content ?? []) as LNode[], { ...ctx, widthCm: this.env.posterWidthCm * width }));
      out.push(col);
    }
    if (out.length && stray.some((x) => !trivial(x))) out[out.length - 1].blocks.push(...this.columnBlocks(stray, ctx));
    return out;
  }

  /** Content of a poster column: block environments, plus loose content wrapped in plain blocks. */
  private columnBlocks(nodes: LNode[], ctx0: Ctx): Block[] {
    const blocks: Block[] = [];
    let loose: LNode[] = [];
    let ctx = ctx0;
    const containsBlock = (m: LNode): boolean => ((m.content ?? []) as LNode[]).some?.((x) => envName(x) in BLOCK_ENVS || ((x.type === 'environment' || x.type === 'group') && containsBlock(x)));
    const flushLoose = () => {
      if (loose.some((m) => !trivial(m))) {
        const sink = new Sink(this);
        this.walk(loose, ctx, sink);
        sink.flush();
        if (sink.elements.length) blocks.push({ id: newId('b'), title: '', variant: 'plain', content: sink.elements });
      }
      loose = [];
    };
    for (const m of nodes) {
      if (m.type === 'environment' && envName(m) in BLOCK_ENVS) {
        flushLoose();
        blocks.push(this.block(m, ctx));
      } else if (m.type === 'macro' && m.content in SIZE_CMDS && !loose.some((x) => !trivial(x))) {
        ctx = { ...ctx, size: SIZE_CMDS[m.content] };
      } else if (m.type === 'macro' && VSPACE_CMDS.has(m.content) && !loose.some((x) => !trivial(x))) {
        this.stats.tweaks++;
      } else if ((m.type === 'environment' || m.type === 'group') && Array.isArray(m.content) && containsBlock(m)) {
        flushLoose();
        const name = envName(m);
        if (m.type === 'environment' && !(name in SIZE_CMDS)) this.warn(`\\begin{${name}} around blocks was ignored.`);
        blocks.push(...this.columnBlocks(m.content, name in SIZE_CMDS ? { ...ctx, size: SIZE_CMDS[name] } : ctx));
      } else loose.push(m);
    }
    flushLoose();
    return blocks;
  }

  private block(m: LNode, ctx: Ctx): Block {
    const titleArg = mandatory(m)[0];
    const title = titleArg ? this.plain(titleArg.content).replace(/\s*\n\s*/g, ' ') : '';
    const sink = new Sink(this);
    this.walk((m.content ?? []) as LNode[], { ...ctx, marks: [], align: 'center' }, sink);
    sink.flush();
    return { id: newId('b'), title, variant: BLOCK_ENVS[envName(m)] ?? 'default', content: sink.elements };
  }

  // -------------------------------------------------------------------------
  // Header information

  /** \author{…} → authors (name, affiliation numbers, presenting) and a trailing "and the X Team". */
  authors(nodes: LNode[]): { authors: { name: string; affiliations: number[]; presenting: boolean }[]; suffix: string } {
    const segs: { nodes: LNode[]; and: boolean }[] = [{ nodes: [], and: false }];
    for (const n of nodes) {
      if (n.type === 'string' && String(n.content).includes(',')) {
        const parts = String(n.content).split(',');
        parts.forEach((p, k) => {
          if (k > 0) segs.push({ nodes: [], and: false });
          if (p) segs[segs.length - 1].nodes.push({ ...n, content: p });
        });
      } else if (n.type === 'string' && n.content === 'and') segs.push({ nodes: [], and: true });
      else if (isMacro(n, 'and', 'AND', '\\', 'newline')) segs.push({ nodes: [], and: false });
      else segs[segs.length - 1].nodes.push(n);
    }
    const authors: { name: string; affiliations: number[]; presenting: boolean }[] = [];
    let suffix = '';
    for (const seg of segs) {
      const affs: number[] = [];
      let presenting = false;
      const rest: LNode[] = [];
      for (const n of seg.nodes) {
        if (isMacro(n, 'textsuperscript', 'inst') && mandatory(n).length) affs.push(...numbers(this.plain(mandatory(n)[0].content)));
        else if (n.type === 'inlinemath' && /^\^/.test(this.mathInner(n))) affs.push(...numbers(this.mathInner(n).replace(/[\^{}]/g, '')));
        else {
          const first = n.type === 'group' ? ((n.content ?? []) as LNode[]).find((x) => x.type !== 'whitespace') : undefined;
          if (isMacro(n, 'textbf', 'underline', 'bfseries', 'bf') || isMacro(first, 'bfseries', 'bf', 'textbf', 'underline')) presenting = true;
          rest.push(n);
        }
      }
      const name = this.plain(rest).replace(/\s+/g, ' ').trim();
      if (!name) continue;
      if (seg.and && !affs.length && (/^the\b/i.test(name) || /\b(team|collaboration|consortium|group|others)\b/i.test(name))) suffix = `and ${name}`;
      else if (/^et\.? al\.?$/i.test(name)) suffix = name;
      else authors.push({ name, affiliations: affs, presenting });
    }
    return { authors, suffix };
  }

  /** \institute{…} → affiliations in number order, and an explicit size wrapper if present. */
  institute(nodes0: LNode[]): { affiliations: string[]; size?: SizeName } {
    let nodes = nodes0.filter((n) => n.type !== 'comment');
    let size: SizeName | undefined;
    const trim = (xs: LNode[]) => xs.filter((n, k) => !(n.type === 'whitespace' && (k === 0 || k === xs.length - 1)));
    nodes = trim(nodes);
    // \small{…}, {\small …} or \small …
    if (nodes[0]?.type === 'macro' && nodes[0].content in SIZE_CMDS) {
      size = SIZE_CMDS[nodes[0].content];
      nodes = trim(nodes.slice(1));
    }
    if (nodes.length === 1 && nodes[0].type === 'group') {
      nodes = trim(nodes[0].content ?? []);
      if (nodes[0]?.type === 'macro' && nodes[0].content in SIZE_CMDS) {
        size = SIZE_CMDS[nodes[0].content];
        nodes = trim(nodes.slice(1));
      }
    }
    const parts: LNode[][] = [[]];
    for (const n of nodes) {
      if (isMacro(n, 'quad', 'qquad', '\\', 'and', 'newline', 'par') || n.type === 'parbreak') parts.push([]);
      else parts[parts.length - 1].push(n);
    }
    const numbered: { n: number | null; text: string }[] = [];
    for (const p of parts) {
      let num: number | null = null;
      const rest = [...p];
      while (rest[0]?.type === 'whitespace') rest.shift();
      if (rest[0] && isMacro(rest[0], 'textsuperscript', 'inst') && mandatory(rest[0]).length) num = numbers(this.plain(mandatory(rest.shift()!)[0].content))[0] ?? null;
      else if (rest[0]?.type === 'inlinemath' && /^\^/.test(this.mathInner(rest[0]))) num = numbers(this.mathInner(rest.shift()!).replace(/[\^{}]/g, ''))[0] ?? null;
      let text = this.plain(rest).replace(/\s+/g, ' ').trim();
      const m = /^(\d+)\s*[:.)]\s*/.exec(text);
      if (num === null && m) {
        num = parseInt(m[1], 10);
        text = text.slice(m[0].length);
      }
      if (text) numbered.push({ n: num, text });
    }
    const affiliations: string[] = [];
    if (numbered.length && numbered.every((x) => x.n !== null && x.n >= 1 && x.n <= 50)) {
      for (const x of numbered.sort((a, b) => a.n! - b.n!)) affiliations[x.n! - 1] = x.text;
      for (let k = 0; k < affiliations.length; k++) affiliations[k] ??= '';
    } else numbered.forEach((x) => affiliations.push(x.text));
    return { affiliations, size };
  }
}

// ---------------------------------------------------------------------------
// Helpers

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** "1,2" / "1-3" / "1, 3" → [1, 2] / [1, 2, 3] / [1, 3]. Non-numeric marks (*, †) are ignored. */
function numbers(s: string): number[] {
  const out: number[] = [];
  for (const part of s.split(/[,;\s]+/)) {
    const r = /^(\d+)\s*[-–]\s*(\d+)$/.exec(part);
    if (r) for (let k = +r[1]; k <= +r[2] && k - +r[1] < 50; k++) out.push(k);
    else if (/^\d+$/.test(part)) out.push(+part);
  }
  return out;
}

function dedent(s: string): string {
  const lines = s.split('\n');
  const indents = lines.slice(1).filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].length);
  const min = indents.length ? Math.min(...indents) : 0;
  return lines.map((l, k) => (k === 0 ? l : l.slice(Math.min(min, /^[ \t]*/.exec(l)![0].length)))).join('\n').trim();
}

const MARK_ORDER = ['size', 'textStyle', 'link', 'bold', 'italic', 'underline', 'strike', 'superscript', 'subscript'];
const markKey = (marks?: RichMark[]) =>
  JSON.stringify(
    [...(marks ?? [])].sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type)),
  );

/** Formatting of a raw inline fragment is baked into its LaTeX (raw nodes carry no marks). */
function bakeMarks(latex: string, marks: RichMark[]): string {
  let s = latex;
  const sorted = [...marks].sort((a, b) => MARK_ORDER.indexOf(b.type) - MARK_ORDER.indexOf(a.type));
  for (const m of sorted) {
    if (m.type === 'bold') s = `\\textbf{${s}}`;
    else if (m.type === 'italic') s = `\\textit{${s}}`;
    else if (m.type === 'underline') s = `\\underline{${s}}`;
    else if (m.type === 'strike') s = `\\sout{${s}}`;
    else if (m.type === 'superscript') s = `\\textsuperscript{${s}}`;
    else if (m.type === 'subscript') s = `\\textsubscript{${s}}`;
    else if (m.type === 'textStyle' && m.attrs?.color) s = `\\textcolor[HTML]{${hexColor(m.attrs.color)}}{${s}}`;
    else if (m.type === 'size' && m.attrs?.size) s = `{${SIZE_LATEX[m.attrs.size as SizeName]} ${s}}`;
    else if (m.type === 'link' && m.attrs?.href) s = `\\href{${m.attrs.href}}{${s}}`;
  }
  return s;
}

/** Clean paragraphs recursively: merge text runs, TeX ligatures, whitespace; drop empty paragraphs. */
function cleanBlocks(blocks: RichNode[]): RichNode[] {
  const out: RichNode[] = [];
  for (const b of blocks) {
    if (b.type === 'paragraph') {
      const content = cleanInline(b.content ?? []);
      if (content.some(isContent)) out.push({ type: 'paragraph', content });
    } else if (b.type === 'listItem') {
      const content = cleanBlocks(b.content ?? []);
      if (content[0]?.type !== 'paragraph') content.unshift({ type: 'paragraph' });
      out.push({ type: 'listItem', content });
    } else if (b.content) out.push({ ...b, content: cleanBlocks(b.content) });
    else out.push(b);
  }
  return out;
}

function cleanInline(nodes: RichNode[]): RichNode[] {
  const merged: RichNode[] = [];
  for (const n of nodes) {
    if (n.type !== 'text') {
      merged.push(n);
      continue;
    }
    if (!n.text) continue;
    const prev = merged[merged.length - 1];
    const blank = !/\S/.test(n.text.replace(/[\u00a0\u2009\u2002\u2003]/g, 'x'));
    if (prev?.type === 'text' && (markKey(prev.marks) === markKey(n.marks) || blank)) prev.text += n.text;
    else merged.push({ ...n });
  }
  for (const n of merged) {
    if (n.type !== 'text') continue;
    let s = n.text!.replace(/[ \t\n\r]+/g, ' ');
    if (!n.marks?.some((m) => m.type === 'link'))
      s = s.replace(/---/g, '—').replace(/--/g, '–').replace(/``/g, '“').replace(/''/g, '”').replace(/`/g, '‘');
    n.text = s;
  }
  // trim at paragraph edges and around line breaks; collapse spaces across nodes
  const out: RichNode[] = [];
  for (let k = 0; k < merged.length; k++) {
    const n = merged[k];
    if (n.type === 'hardBreak' && (!out.some(isContent) || !merged.slice(k + 1).some(isContent))) continue;
    if (n.type === 'text') {
      const prev = out[out.length - 1];
      const next = merged[k + 1];
      if (!prev || prev.type === 'hardBreak' || (prev.type === 'text' && prev.text!.endsWith(' '))) n.text = n.text!.replace(/^ +/, '');
      if (!next || next.type === 'hardBreak' || !merged.slice(k + 1).some(isContent)) n.text = n.text!.replace(/ +$/, '');
      if (!n.text) continue;
    }
    out.push(n);
  }
  return out;
}

/** Rich content → plain text (titles, author names): $math$, \n for line breaks. */
function richPlain(blocks: RichNode[]): string {
  const inline = (nodes: RichNode[]) =>
    nodes
      .map((n) => {
        if (n.type === 'text') return n.text ?? '';
        if (n.type === 'inlineMath') return `$${n.attrs?.latex ?? ''}$`;
        if (n.type === 'hardBreak') return '\n';
        if (n.type === 'rawInline')
          return String(n.attrs?.latex ?? '')
            .replace(/\\[A-Za-z@]+\*?/g, '')
            .replace(/[{}]/g, '');
        return '';
      })
      .join('');
  return blocks
    .map((b) => (b.type === 'paragraph' ? inline(b.content ?? []) : b.content ? richPlain(b.content) : ''))
    .filter(Boolean)
    .join(' ');
}
