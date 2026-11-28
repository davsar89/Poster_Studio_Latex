import type { CSSProperties } from 'react';
import katex from 'katex';
import {
  SIZES,
  SIZE_PT,
  walkElements,
  walkRich,
  type Poster,
  type SizeName,
  type Theme,
} from '@ps/shared';

/** CSS px per cm (CSS reference pixel = 1/96 in). */
export const PX_PER_CM = 96 / 2.54;
export const HMARGIN_CM = 1;

const FONT_STACK: Record<Theme['font'], string> = {
  // LaTeX sets this in phv, URW's Nimbus Sans: the same font first, then fonts with Helvetica's widths.
  'helvetica-euler': "'Nimbus Sans', 'Nimbus Sans L', Helvetica, Arial, 'Liberation Sans', 'Helvetica Neue', sans-serif",
  palatino: "'Palatino Linotype', Palatino, 'TeX Gyre Pagella', 'URW Palladio L', 'Book Antiqua', serif",
  lmodern: "'Latin Modern Sans', 'CMU Sans Serif', 'Segoe UI', sans-serif",
  sourcesans: "'Source Sans 3', 'Source Sans Pro', 'Segoe UI', sans-serif",
};

export function fontSizePt(theme: Theme, size: SizeName) {
  return SIZE_PT[size][0] * theme.size.scale;
}

export function posterVars(p: Poster): CSSProperties {
  const t = p.theme;
  const v: Record<string, string> = {
    '--ps-font': FONT_STACK[t.font],
    '--ps-primary': t.colors.primary,
    '--ps-secondary': t.colors.secondary,
    '--ps-text': t.colors.text,
    '--ps-block-title-text': t.colors.blockTitleText,
    '--ps-block-body': t.colors.blockBody,
    '--ps-highlight-body': t.colors.highlightBody,
    '--ps-alert-title': t.colors.alertTitle,
    '--ps-authors': t.colors.authors,
    '--ps-contact': t.colors.contact,
  };
  for (const s of SIZES) v[`--fs-${s}`] = `${fontSizePt(t, s).toFixed(2)}pt`;
  const base = fontSizePt(t, t.bodySize);
  v['--ps-par-gap'] = `${(t.spacing.paragraphGap * base).toFixed(2)}pt`;
  v['--ps-par-indent'] = `${(t.spacing.paragraphIndent * base).toFixed(2)}pt`;
  v['--ps-li-gap'] = `${(t.spacing.listItemGap * base).toFixed(2)}pt`;
  return v as CSSProperties;
}

export const sizeVar = (s?: SizeName) => (s ? `var(--fs-${s})` : undefined);

/** Parse simple \newcommand / \def / \DeclareMathOperator definitions into KaTeX macros. */
export function katexMacros(src: string): Record<string, string> {
  const macros: Record<string, string> = {};
  const balanced = (s: string, i: number): [string, number] | null => {
    if (s[i] !== '{') return null;
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === '{') depth++;
      else if (s[j] === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
    }
    return null;
  };
  const re = /\\(?:re)?newcommand\*?\s*\{?\\([A-Za-z]+)\}?\s*(?:\[(\d)\])?\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const body = balanced(src, re.lastIndex);
    if (body) macros['\\' + m[1]] = body[0];
  }
  const op = /\\DeclareMathOperator\*?\s*\{\\([A-Za-z]+)\}\s*\{([^}]*)\}/g;
  while ((m = op.exec(src))) macros['\\' + m[1]] = `\\operatorname{${m[2]}}`;
  return macros;
}

const katexCache = new Map<string, string>();
export function renderMath(latex: string, display: boolean, macros: Record<string, string>, macroKey = ''): string {
  const k = `${display ? 'D' : 'I'}|${macroKey}|${latex}`;
  let html = katexCache.get(k);
  if (html === undefined) {
    try {
      html = katex.renderToString(latex || '\\square', {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        macros: { ...macros },
        output: 'htmlAndMathml',
      });
    } catch (e) {
      html = `<span style="color:#b91c1c">${String(e)}</span>`;
    }
    if (katexCache.size > 4000) katexCache.clear();
    katexCache.set(k, html);
  }
  return html;
}

/** Equation numbers in document order, keyed by `${elementId}` or `${elementId}:${n}` for display math in text. */
export function equationNumbers(p: Poster): Map<string, number> {
  const map = new Map<string, number>();
  let n = 0;
  walkElements(p, (el) => {
    if (el.hidden) return;
    if (el.type === 'equation' && el.numbered) map.set(el.id, ++n);
    if (el.type === 'text') {
      let k = 0;
      walkRich(el.doc, (node) => {
        if (node.type === 'displayMath') {
          if (node.attrs?.numbered) map.set(`${el.id}:${k}`, ++n);
          k++;
        }
      });
    }
  });
  return map;
}

export function columnWidthsPct(p: Poster): number[] {
  const s = p.columns.reduce((a, c) => a + c.width, 0) || 1;
  return p.columns.map((c) => (c.width / s) * 100);
}

/** Relative luminance contrast ratio (WCAG). */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (!m) return 0;
    const [r, g, bl] = [0, 2, 4].map((i) => {
      const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
