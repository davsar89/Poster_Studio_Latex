/** Minimal BibTeX parser: enough to list, search and format entries. */
export interface BibEntry {
  key: string;
  type: string;
  fields: Record<string, string>;
}

export function parseBib(src: string): BibEntry[] {
  const out: BibEntry[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const at = src.indexOf('@', i);
    if (at < 0) break;
    const m = /^@\s*([a-zA-Z]+)\s*([{(])/.exec(src.slice(at, at + 64));
    if (!m) {
      i = at + 1;
      continue;
    }
    const type = m[1].toLowerCase();
    let j = at + m[0].length;
    const close = m[2] === '{' ? '}' : ')';
    // find matching close
    let depth = 1;
    let k = j;
    while (k < n && depth > 0) {
      const c = src[k];
      if (c === '{' || (close === ')' && c === '(')) depth++;
      else if (c === '}' || (close === ')' && c === ')')) depth--;
      k++;
    }
    const body = src.slice(j, k - 1);
    i = k;
    if (type === 'comment' || type === 'preamble' || type === 'string') continue;
    const comma = body.indexOf(',');
    if (comma < 0) continue;
    const key = body.slice(0, comma).trim();
    out.push({ key, type, fields: parseFields(body.slice(comma + 1)) });
  }
  return out;
}

function parseFields(s: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let i = 0;
  const n = s.length;
  while (i < n) {
    const m = /^[\s,]*([a-zA-Z_\-:.]+)\s*=\s*/.exec(s.slice(i));
    if (!m) break;
    i += m[0].length;
    const name = m[1].toLowerCase();
    let value = '';
    // value may be concatenation with #
    for (;;) {
      if (s[i] === '{') {
        let depth = 1;
        let k = i + 1;
        while (k < n && depth > 0) {
          if (s[k] === '{') depth++;
          else if (s[k] === '}') depth--;
          k++;
        }
        value += s.slice(i + 1, k - 1);
        i = k;
      } else if (s[i] === '"') {
        let k = i + 1;
        let depth = 0;
        while (k < n && !(s[k] === '"' && depth === 0)) {
          if (s[k] === '{') depth++;
          else if (s[k] === '}') depth--;
          k++;
        }
        value += s.slice(i + 1, k);
        i = k + 1;
      } else {
        const mm = /^[^,#}\s]+/.exec(s.slice(i));
        value += mm ? mm[0] : '';
        i += mm ? mm[0].length : 1;
      }
      const ws = /^\s*#\s*/.exec(s.slice(i));
      if (ws) i += ws[0].length;
      else break;
    }
    fields[name] = value.replace(/\s+/g, ' ').trim();
  }
  return fields;
}

/** Strip common LaTeX markup for display. */
export function cleanTex(s = ''): string {
  return s
    .replace(/\\(?:textit|textbf|emph|mathrm|text)\{([^}]*)\}/g, '$1')
    .replace(/\\["'`^~=.]\{?([a-zA-Z])\}?/g, '$1')
    .replace(/\\(o|O|ae|AE|aa|AA|ss)\b\s?/g, (_, c: string) => ({ o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', aa: 'å', AA: 'Å', ss: 'ß' })[c] ?? c)
    .replace(/[{}]/g, '')
    .replace(/\\&/g, '&')
    .replace(/~/g, ' ')
    .trim();
}

export function bibAuthors(e: BibEntry): string[] {
  const a = e.fields.author || e.fields.editor || '';
  if (!a) return [];
  return a.split(/\s+and\s+/i).map((p) => {
    const t = cleanTex(p.trim());
    if (t.includes(',')) return t.split(',')[0].trim();
    const parts = t.split(/\s+/);
    return parts[parts.length - 1];
  });
}

/** "(Dwyer et al., 2012)" style label used in the preview. */
export function citeLabel(e: BibEntry | undefined, key: string): string {
  if (!e) return key;
  const authors = bibAuthors(e);
  const year = e.fields.year || (e.fields.date || '').slice(0, 4) || 'n.d.';
  let who = authors[0] ?? cleanTex(e.fields.organization || e.fields.institution || key);
  if (authors.length === 2) who = `${authors[0]} and ${authors[1]}`;
  else if (authors.length > 2) who = `${authors[0]} et al.`;
  return `${who}, ${year}`;
}

/** Short reference-list line used in the preview of the References element. */
export function formatReference(e: BibEntry): string {
  const f = e.fields;
  const authors = cleanTex(f.author || '').split(/\s+and\s+/i).join(', ');
  const venue = cleanTex(f.journal || f.booktitle || f.publisher || f.howpublished || f.institution || '');
  const parts = [authors, cleanTex(f.title || ''), venue, [f.volume, f.number ? `(${f.number})` : ''].join(''), f.pages, f.year]
    .map((s) => (s || '').trim())
    .filter(Boolean);
  return parts.join('. ') + (f.doi ? `. doi:${f.doi}` : '');
}
