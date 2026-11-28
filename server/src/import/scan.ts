/**
 * Low-level helpers that work directly on LaTeX source text (no AST): comment masking,
 * brace matching, a small preamble tokenizer, key=value lists and dimensions.
 */

const isLetter = (c: string | undefined) => !!c && /[A-Za-z]/.test(c);

/** Replace every comment by spaces, keeping all offsets (and newlines) intact. */
export function maskComments(s: string): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      out += s.slice(i, i + 2);
      i += 2;
    } else if (c === '%') {
      let e = s.indexOf('\n', i);
      if (e < 0) e = s.length;
      out += ' '.repeat(e - i);
      i = e;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Skip spaces, newlines (but not blank lines) and comments. */
export function skipSpace(s: string, i: number): number {
  let newlines = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '%') {
      const e = s.indexOf('\n', i);
      i = e < 0 ? s.length : e + 1;
      newlines = 1; // the comment ate the newline; the next line starts fresh
    } else if (c === '\n') {
      if (++newlines > 1) break;
      i++;
    } else if (c === ' ' || c === '\t' || c === '\r') i++;
    else break;
  }
  return i;
}

/** s[i] === '{': index just after the matching '}' (or -1). Escapes and comments are honoured. */
export function matchGroup(s: string, i: number): number {
  let depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i++;
    else if (c === '%') {
      const e = s.indexOf('\n', i);
      if (e < 0) return -1;
      i = e;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

/** s[i] === open (e.g. '[' or '<'): index after the matching close at brace depth 0 (or -1). */
export function matchDelim(s: string, i: number, open: string, close: string): number {
  let braces = 0;
  let depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i++;
    else if (c === '{') braces++;
    else if (c === '}') braces--;
    else if (braces === 0 && c === open && open !== close) depth++;
    else if (braces === 0 && c === close) {
      if (open === close || --depth === 0) return i + 1;
    } else if (c === '\n' && s[i + 1] === '\n') return -1;
  }
  return -1;
}

/** Read a control sequence at s[i] === '\\'. */
export function readCs(s: string, i: number, atLetter = false): { name: string; end: number } {
  let j = i + 1;
  if (isLetter(s[j]) || (atLetter && s[j] === '@')) {
    while (j < s.length && (isLetter(s[j]) || (atLetter && s[j] === '@'))) j++;
    return { name: s.slice(i + 1, j), end: j };
  }
  return { name: s[j] ?? '', end: Math.min(j + 1, s.length) };
}

// ---------------------------------------------------------------------------
// Preamble tokenizer

export interface StmtArg {
  open: string; // '{', '[', '<', '*' or '' for a bare control sequence argument
  inner: string;
}
export interface Stmt {
  cmd: string; // control sequence name without backslash ('' for stray text)
  text: string; // verbatim source of the whole statement
  args: StmtArg[];
  start: number;
  end: number;
}

const DEF_CMDS = new Set(['def', 'gdef', 'edef', 'xdef']);
const NEWCMD = new Set([
  'newcommand',
  'renewcommand',
  'providecommand',
  'DeclareRobustCommand',
  'newenvironment',
  'renewenvironment',
  'DeclareMathOperator',
  'NewDocumentCommand',
  'RenewDocumentCommand',
  'newlength',
  'newsavebox',
  'newcounter',
  'newif',
  'colorlet',
]);

/**
 * Split a preamble (or .sty) into statements: a control sequence with all the
 * [..] {..} arguments that directly follow it. `\def`, `\let` and
 * `\makeatletter … \makeatother` regions are kept together.
 */
export function tokenize(src: string, atLetter = false): Stmt[] {
  const out: Stmt[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '%') {
      const e = src.indexOf('\n', i);
      i = e < 0 ? src.length : e + 1;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const start = i;
    if (c !== '\\') {
      // stray text: up to the end of the line
      let e = src.indexOf('\n', i);
      if (e < 0) e = src.length;
      const m = maskComments(src.slice(i, e)).search(/\s*$/);
      out.push({ cmd: '', text: src.slice(i, i + m), args: [], start, end: i + m });
      i = e;
      continue;
    }
    const cs = readCs(src, i, atLetter);
    let j = cs.end;
    const args: StmtArg[] = [];
    if (cs.name === 'makeatletter') {
      const k = maskComments(src).indexOf('\\makeatother', j);
      j = k < 0 ? src.length : k + '\\makeatother'.length;
      out.push({ cmd: 'makeatletter', text: src.slice(start, j), args: [{ open: '', inner: src.slice(cs.end, k < 0 ? j : k) }], start, end: j });
      i = j;
      continue;
    }
    if (DEF_CMDS.has(cs.name) || cs.name === 'let') {
      let k = skipSpace(src, j);
      if (src[k] === '\\') {
        const target = readCs(src, k, true);
        args.push({ open: '', inner: src.slice(k, target.end) });
        k = target.end;
      }
      if (cs.name === 'let') {
        k = skipSpace(src, k);
        if (src[k] === '=') k = skipSpace(src, k + 1);
        if (src[k] === '\\') k = readCs(src, k, true).end;
        else k++;
        j = k;
      } else {
        // parameter text up to the body
        const brace = src.indexOf('{', k);
        if (brace >= 0) {
          const e = matchGroup(src, brace);
          if (e > 0) {
            args.push({ open: '{', inner: src.slice(brace + 1, e - 1) });
            j = e;
          }
        }
      }
      out.push({ cmd: cs.name, text: src.slice(start, j), args, start, end: j });
      i = j;
      continue;
    }
    // greedy arguments
    let first = true;
    for (;;) {
      const k = skipSpace(src, j);
      const ch = src[k];
      if (ch === '*' && k === j && first) {
        args.push({ open: '*', inner: '' });
        j = k + 1;
      } else if (ch === '{') {
        const e = matchGroup(src, k);
        if (e < 0) break;
        args.push({ open: '{', inner: src.slice(k + 1, e - 1) });
        j = e;
      } else if (ch === '[') {
        const e = matchDelim(src, k, '[', ']');
        if (e < 0) break;
        args.push({ open: '[', inner: src.slice(k + 1, e - 1) });
        j = e;
      } else if (ch === '<' && cs.name === 'mode' && first) {
        const e = matchDelim(src, k, '<', '>');
        if (e < 0) break;
        args.push({ open: '<', inner: src.slice(k + 1, e - 1) });
        j = e;
      } else if (ch === '\\' && first && NEWCMD.has(cs.name)) {
        // \newcommand\foo{..}
        const t = readCs(src, k, true);
        args.push({ open: '', inner: src.slice(k, t.end) });
        j = t.end;
      } else break;
      first = false;
    }
    out.push({ cmd: cs.name, text: src.slice(start, j), args, start, end: j });
    i = j;
  }
  return out;
}

/** The inner text of the n-th argument with the given opening mark. */
export function argOf(st: Stmt, open: string, n = 0): string | undefined {
  return st.args.filter((a) => a.open === open)[n]?.inner;
}

/** Parse "a=1, b = {x,y}, c" into a map (keys without value map to ''). */
export function parseKeyVals(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let depth = 0;
  let cur = '';
  const parts: string[] = [];
  for (const c of s) {
    if (c === '{') depth++;
    if (c === '}') depth--;
    if (c === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += c;
  }
  parts.push(cur);
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    const eq = t.indexOf('=');
    if (eq < 0) out[t] = '';
    else out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim().replace(/^\{([\s\S]*)\}$/, '$1');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dimensions

const PT_PER: Record<string, number> = {
  pt: 1,
  bp: 72.27 / 72,
  mm: 72.27 / 25.4,
  cm: 72.27 / 2.54,
  in: 72.27,
  pc: 12,
  dd: 1238 / 1157,
  cc: (12 * 1238) / 1157,
  sp: 1 / 65536,
};
const RELATIVE_WIDTH = /^\\(linewidth|textwidth|columnwidth|hsize|paperwidth)$/;

/** Length in em (given the size of 1em in pt), or null if not a plain length. */
export function lengthToEm(s: string, emPt: number): number | null {
  const m = /^\s*([+-]?)\s*(\d*\.?\d+|\d+\.)\s*(pt|bp|mm|cm|in|pc|dd|cc|sp|em|ex|\\baselineskip)\b/.exec(s.replace(/\s+/g, ' '));
  if (!m) return null;
  const v = parseFloat(m[2]) * (m[1] === '-' ? -1 : 1);
  const unit = m[3];
  if (unit === 'em') return v;
  if (unit === 'ex') return v * 0.45;
  if (unit === '\\baselineskip') return v * 1.2;
  return (v * PT_PER[unit]) / emPt;
}

/**
 * A width like "0.83\linewidth", "\textwidth" or "12cm". Returns a fraction of the
 * line width (relative) or an absolute size in cm.
 */
export function parseWidth(s: string): { frac: number } | { cm: number } | null {
  const t = s.replace(/\s+/g, '');
  const rel = /^(\d*\.?\d*)(\\[A-Za-z]+)$/.exec(t);
  if (rel && RELATIVE_WIDTH.test(rel[2])) {
    const f = rel[1] === '' ? 1 : parseFloat(rel[1]);
    return Number.isFinite(f) ? { frac: f } : null;
  }
  const abs = /^(\d*\.?\d+)(pt|bp|mm|cm|in|pc)$/.exec(t);
  if (abs) return { cm: (parseFloat(abs[1]) * PT_PER[abs[2]]) / PT_PER.cm };
  return null;
}

// ---------------------------------------------------------------------------
// Text-mode symbols

/** Accent commands → Unicode combining characters. */
export const ACCENTS: Record<string, string> = {
  "'": '\u0301',
  '`': '\u0300',
  '^': '\u0302',
  '"': '\u0308',
  '~': '\u0303',
  '=': '\u0304',
  '.': '\u0307',
  u: '\u0306',
  v: '\u030c',
  H: '\u030b',
  c: '\u0327',
  d: '\u0323',
  b: '\u0331',
  r: '\u030a',
  k: '\u0328',
};

/** Text symbols and escapes that map to plain characters. */
export const SYMBOLS: Record<string, string> = {
  '%': '%',
  '&': '&',
  _: '_',
  '#': '#',
  $: '$',
  '{': '{',
  '}': '}',
  ' ': ' ',
  ',': '\u2009',
  ';': ' ',
  ':': ' ',
  '!': '',
  '-': '',
  '/': '',
  '@': '',
  o: 'ø',
  O: 'Ø',
  ae: 'æ',
  AE: 'Æ',
  aa: 'å',
  AA: 'Å',
  oe: 'œ',
  OE: 'Œ',
  ss: 'ß',
  l: 'ł',
  L: 'Ł',
  i: 'ı',
  j: 'ȷ',
  ldots: '…',
  dots: '…',
  textellipsis: '…',
  textendash: '–',
  textemdash: '—',
  textbullet: '•',
  textdegree: '°',
  textmu: 'µ',
  textbackslash: '\\',
  textasciitilde: '~',
  textasciicircum: '^',
  textless: '<',
  textgreater: '>',
  textbar: '|',
  textquoteleft: '‘',
  textquoteright: '’',
  textquotedblleft: '“',
  textquotedblright: '”',
  S: '§',
  P: '¶',
  copyright: '©',
  textcopyright: '©',
  textregistered: '®',
  texttrademark: '™',
  pounds: '£',
  textsterling: '£',
  euro: '€',
  texteuro: '€',
  dag: '†',
  ddag: '‡',
  textdagger: '†',
  textdaggerdbl: '‡',
  quad: '\u2003',
  qquad: '\u2003\u2003',
  enspace: '\u2002',
  thinspace: '\u2009',
  textperiodcentered: '·',
  textpm: '±',
  texttimes: '×',
};

/** Combine a base character with a LaTeX accent command. */
export function applyAccent(accent: string, base: string): string {
  const mark = ACCENTS[accent];
  if (!mark) return base;
  const b = base === '\\i' || base === 'ı' ? 'i' : base === '\\j' || base === 'ȷ' ? 'j' : base;
  return (b.slice(0, 1) + mark).normalize('NFC') + b.slice(1);
}
