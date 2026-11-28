/** Unicode characters that pdflatex + inputenc(utf8) + OT1 fonts don't handle well, mapped to LaTeX. */
const UNICODE_MAP: Record<string, string> = {
  '‑': '-', // non-breaking hyphen
  '‐': '-',
  ' ': '~',
  ' ': '\\,',
  ' ': '\\,',
  '\u2002': '\\enspace{}',
  '\u2003': '\\quad{}',
  '×': '\\ensuremath{\\times}',
  '≈': '\\ensuremath{\\approx}',
  '≤': '\\ensuremath{\\leq}',
  '≥': '\\ensuremath{\\geq}',
  '≠': '\\ensuremath{\\neq}',
  '∝': '\\ensuremath{\\propto}',
  '∼': '\\ensuremath{\\sim}',
  '≲': '\\ensuremath{\\lesssim}',
  '≳': '\\ensuremath{\\gtrsim}',
  '±': '\\ensuremath{\\pm}',
  '→': '\\ensuremath{\\rightarrow}',
  '⇒': '\\ensuremath{\\Rightarrow}',
  '←': '\\ensuremath{\\leftarrow}',
  '↔': '\\ensuremath{\\leftrightarrow}',
  '∞': '\\ensuremath{\\infty}',
  '∂': '\\ensuremath{\\partial}',
  '∇': '\\ensuremath{\\nabla}',
  '√': '\\ensuremath{\\surd}',
  '∈': '\\ensuremath{\\in}',
  'ℓ': '\\ensuremath{\\ell}',
  '−': '\\ensuremath{-}',
  '°': '\\ensuremath{^\\circ}',
  'µ': '\\ensuremath{\\mu}',
  '•': '\\textbullet{}',
  '·': '\\textperiodcentered{}',
  '†': '\\textdagger{}',
  '‡': '\\textdaggerdbl{}',
  '™': '\\texttrademark{}',
  '€': '\\texteuro{}',
  '…': '\\ldots{}',
  // guillemets: the default OT1 encoding has no \guilsingl… / \guillemot… glyphs
  '‹': '\\ensuremath{\\langle}',
  '›': '\\ensuremath{\\rangle}',
  '«': '\\ensuremath{\\ll}',
  '»': '\\ensuremath{\\gg}',
  '²': '\\textsuperscript{2}',
  '³': '\\textsuperscript{3}',
  '¹': '\\textsuperscript{1}',
  '⁰': '\\textsuperscript{0}',
  '⁴': '\\textsuperscript{4}',
  '⁵': '\\textsuperscript{5}',
  '⁶': '\\textsuperscript{6}',
  '⁷': '\\textsuperscript{7}',
  '⁸': '\\textsuperscript{8}',
  '⁹': '\\textsuperscript{9}',
  '⁻': '\\textsuperscript{-}',
  '′': '\\ensuremath{\\prime}',
};

const GREEK =
  'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(
    ' ',
  );
for (let i = 0; i < GREEK.length; i++) {
  if (GREEK[i] === 'omicron') continue;
  const lower = String.fromCharCode(0x3b1 + i + (i >= 17 ? 1 : 0)); // skip final sigma (U+03C2)
  UNICODE_MAP[lower] = `\\ensuremath{\\${GREEK[i]}}`;
  const upperName = GREEK[i][0].toUpperCase() + GREEK[i].slice(1);
  if (['Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega'].includes(upperName)) {
    const upper = String.fromCharCode(0x391 + i + (i >= 17 ? 1 : 0));
    UNICODE_MAP[upper] = `\\ensuremath{\\${upperName}}`;
  }
}

const SPECIAL: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '%': '\\%',
  _: '\\_',
  '^': '\\textasciicircum{}',
  '~': '\\textasciitilde{}',
  '<': '\\textless{}',
  '>': '\\textgreater{}',
};

/** Escape plain text for LaTeX. */
export function escapeTex(s: string): string {
  let out = '';
  for (const ch of s) {
    if (SPECIAL[ch]) out += SPECIAL[ch];
    else if (UNICODE_MAP[ch]) out += UNICODE_MAP[ch];
    else out += ch;
  }
  return out;
}

/** Escape text but keep $...$ math segments verbatim (used for titles). */
export function escapeWithMath(s: string): string {
  const parts = s.split(/(\$[^$]+\$)/g);
  return parts.map((p) => (p.startsWith('$') && p.endsWith('$') && p.length > 2 ? p : escapeTex(p))).join('');
}

/** Hex colour "#aabbcc" → "AABBCC" for xcolor's HTML model. */
export function hexColor(c: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (m) return m[1].toUpperCase();
  const s = /^#?([0-9a-f]{3})$/i.exec(c.trim());
  if (s)
    return s[1]
      .split('')
      .map((x) => x + x)
      .join('')
      .toUpperCase();
  return '000000';
}

/** Make a filename safe for \includegraphics: no spaces or TeX specials. */
export function safeFileName(name: string): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : '';
  const clean = stem
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return (clean || 'file') + ext;
}

/** Number formatting for TeX dimensions (no exponent, max 4 decimals). */
export function num(n: number): string {
  return (Math.round(n * 10000) / 10000).toString();
}
