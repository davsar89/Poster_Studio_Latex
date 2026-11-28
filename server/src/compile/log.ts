import type { SourceRange } from '../latex/serialize.js';

export interface Diagnostic {
  severity: 'error' | 'warning';
  message: string; // plain-language
  detail: string; // raw log excerpt
  line?: number;
  targetId?: string;
  targetKind?: SourceRange['kind'];
}

export interface ColumnMeasure {
  column: number;
  naturalPt: number;
  availablePt: number;
}

export interface ParsedLog {
  diagnostics: Diagnostic[];
  columns: ColumnMeasure[];
  rerun: boolean;
  fatal: boolean;
}

function explain(msg: string, context: string): string {
  const m = msg.trim();
  let r: RegExpExecArray | null;
  if ((r = /Undefined control sequence/.exec(m))) {
    const cmd = /(\\[A-Za-z@]+)\s*$/.exec(context.split('\n')[0] ?? '')?.[1];
    return `Unknown LaTeX command${cmd ? ` ${cmd}` : ''}. Check raw LaTeX, macros or math.`;
  }
  if ((r = /File [`'"]([^'`"]+)' not found/.exec(m))) return `File "${r[1]}" was not found. Re-upload the image or pick another one.`;
  if (/Missing \$ inserted/.test(m)) return 'A math symbol (like ^ or _) appears outside math. Put it inside an equation or inline math.';
  if ((r = /Unicode character (.) \(U\+([0-9A-F]+)\)/.exec(m))) return `The character "${r[1]}" (U+${r[2]}) can't be typeset. Replace it or insert it as math.`;
  if (/Extra alignment tab|Misplaced alignment tab/.test(m)) return 'A "&" is used outside a table or aligned equation.';
  if (/Runaway argument|Paragraph ended before|Missing \} inserted|Extra \}/.test(m)) return 'Unbalanced braces { } in LaTeX code.';
  if (/Environment (\w+) undefined/.test(m)) return `${m}. A package may be missing from the preamble.`;
  if (/Emergency stop/.test(m)) return 'LaTeX stopped because of an earlier error.';
  if (/Dimension too large/.test(m)) return 'A size or spacing value is too large.';
  if (/Missing number/.test(m)) return 'A number was expected (check sizes and spacing values).';
  return m;
}

/** Find the most specific generated element/block containing a .tex line. */
export function locate(map: SourceRange[], line: number): SourceRange | undefined {
  let best: SourceRange | undefined;
  for (const r of map) {
    if (line < r.start || line > r.end) continue;
    if (!best || r.end - r.start < best.end - best.start) best = r;
  }
  return best;
}

/** When Beamer buffers a frame and reports an error at \end{frame}, try finding the offending token in mapped lines. */
function locateFallback(map: SourceRange[], texSource: string | undefined, msg: string, ctx: string): SourceRange | undefined {
  if (!texSource) return undefined;
  let needle: string | undefined;
  if (/Undefined control sequence/.test(msg)) {
    needle = /(\\[A-Za-z@]+)\s*$/.exec(ctx.split('\n')[0] ?? '')?.[1];
  } else {
    const env = /Environment (\w+) undefined/.exec(msg);
    if (env) needle = `\\begin{${env[1]}}`;
  }
  if (!needle) return undefined;
  const lines = texSource.split('\n');
  for (let idx = 0; idx < lines.length; idx++) {
    if (!lines[idx].includes(needle)) continue;
    const loc = locate(map, idx + 1);
    if (loc && (loc.kind === 'element' || loc.kind === 'block' || loc.kind === 'preamble')) return loc;
  }
  return undefined;
}

export function parseLog(log: string, map: SourceRange[], texName = 'poster.tex', texSource?: string): ParsedLog {
  const lines = log.split(/\r?\n/);
  const diagnostics: Diagnostic[] = [];
  const columns: ColumnMeasure[] = [];
  let rerun = false;
  let fatal = false;
  const errRe = new RegExp(`^(?:\\./)?${texName.replace('.', '\\.')}:(\\d+): (.*)$`);

  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    let m: RegExpExecArray | null;
    if ((m = /^PS-COL:(\d+):([\d.]+)pt:([\d.]+)pt/.exec(L))) {
      columns.push({ column: +m[1], naturalPt: +m[2], availablePt: +m[3] });
      continue;
    }
    if ((m = errRe.exec(L)) || (m = /^! (.*)$/.exec(L))) {
      const lineNo = m.length > 2 ? +m[1] : undefined;
      const msg = m.length > 2 ? m[2] : m[1];
      const ctx = lines.slice(i + 1, i + 6).join('\n');
      let texLine = lineNo;
      const lm = /^l\.(\d+)/m.exec(ctx);
      if (!texLine && lm) texLine = +lm[1];
      const loc = (texLine ? locate(map, texLine) : undefined) ?? locateFallback(map, texSource, msg, ctx);
      diagnostics.push({
        severity: 'error',
        message: explain(msg, ctx),
        detail: [L, ...lines.slice(i + 1, i + 6)].join('\n').trim(),
        line: texLine,
        targetId: loc?.id,
        targetKind: loc?.kind,
      });
      if (/Emergency stop|Fatal error/.test(msg)) fatal = true;
      continue;
    }
    if ((m = /Citation [`'](.+?)' on page \d+ undefined on input line (\d+)/.exec(L))) {
      const loc = locate(map, +m[2]);
      if (!diagnostics.some((d) => d.message.includes(`"${m![1]}"`)))
        diagnostics.push({
          severity: 'warning',
          message: `Citation "${m[1]}" is not in the bibliography (refs.bib).`,
          detail: L,
          line: +m[2],
          targetId: loc?.id,
          targetKind: loc?.kind,
        });
      continue;
    }
    if ((m = /Missing character: There is no (.+?) in font/.exec(L))) {
      diagnostics.push({ severity: 'warning', message: `Character ${m[1]} is missing from the font and was dropped.`, detail: L });
      continue;
    }
    if ((m = /^Overfull \\hbox \(([\d.]+)pt too wide\).*lines (\d+)--(\d+)/.exec(L))) {
      const pt = +m[1];
      if (pt > 20) {
        const loc = locate(map, +m[2]);
        diagnostics.push({
          severity: 'warning',
          message: `Content is ${(pt / 28.45).toFixed(1)} cm wider than its box (long word, URL or wide image).`,
          detail: L,
          line: +m[2],
          targetId: loc?.id,
          targetKind: loc?.kind,
        });
      }
      continue;
    }
    if (/Rerun to get|Label\(s\) may have changed|Rerun LaTeX/.test(L)) rerun = true;
  }
  return { diagnostics, columns, rerun, fatal };
}
