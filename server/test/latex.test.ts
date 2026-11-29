import { describe, expect, it } from 'vitest';
import { blankPoster, captionDoc, newElement, parseBib, citeLabel, collectCitations, figureNumbers, headerLayout, matchedRatios, posterSchema, richPlainText, type Poster, type SplitElement } from '@ps/shared';
import { escapeTex, escapeWithMath, safeFileName, hexColor } from '../src/latex/escape.js';
import { serializePoster, type SerializeOptions } from '../src/latex/serialize.js';
import { themeSty } from '../src/latex/theme.js';
import { parseLog, locate } from '../src/compile/log.js';
import { migrate } from '../src/projects.js';

const opts: SerializeOptions = {
  graphicsPaths: ['assets/'],
  resolveAsset: (a) => (a.endsWith('.eps') ? a.replace(/\.eps$/, '-eps-converted-to.pdf') : a),
  dims: { 'a.png': { width: 400, height: 200 }, 'b.png': { width: 100, height: 100 } },
  bibName: 'refs',
  hasBib: true,
};

function posterWith(...els: any[]): Poster {
  const p = blankPoster();
  p.columns[0].blocks[0].content = els;
  return p;
}

describe('escapeTex', () => {
  it('escapes LaTeX specials', () => {
    expect(escapeTex('50% & $5 #1 a_b {x} ~ ^ \\')).toBe('50\\% \\& \\$5 \\#1 a\\_b \\{x\\} \\textasciitilde{} \\textasciicircum{} \\textbackslash{}');
  });
  it('maps unicode that pdflatex dislikes', () => {
    expect(escapeTex('B‑2 ≈ 3×10³ α')).toBe('B-2 \\ensuremath{\\approx} 3\\ensuremath{\\times}10\\textsuperscript{3} \\ensuremath{\\alpha}');
  });
  it('keeps $math$ in titles', () => {
    expect(escapeWithMath('Flux $F^{re}$ & more')).toBe('Flux $F^{re}$ \\& more');
  });
  it('makes safe file names', () => {
    expect(safeFileName('Generated Image December 02, 2025 - 4_40PM.jpeg')).toBe('Generated-Image-December-02-2025-4_40PM.jpeg');
  });
  it('normalises colours', () => {
    expect(hexColor('#a0b')).toBe('AA00BB');
  });
});

describe('serializePoster', () => {
  it('produces a complete document with header info', () => {
    const p = blankPoster();
    p.meta.title = 'Line one\nLine two';
    const { tex } = serializePoster(p, opts);
    expect(tex).toContain('\\documentclass[final,12pt]{beamer}');
    expect(tex).toContain('\\title{Line one\\\\ Line two}');
    expect(tex).toContain('\\textbf{First Author}\\textsuperscript{1}');
    expect(tex).toContain('width=160,height=96,scale=0.9');
    expect(tex.trim().endsWith('\\end{document}')).toBe(true);
    // no floats: they create gaps
    expect(tex).not.toMatch(/\\begin\{figure\}/);
  });

  it('renders rich text: lists, marks, math, citations', () => {
    const text = newElement('text', {
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Bold', marks: [{ type: 'bold' }] },
              { type: 'text', text: ' and ' },
              { type: 'inlineMath', attrs: { latex: 'x^2' } },
              { type: 'text', text: ' old', marks: [{ type: 'strike' }] },
            ],
          },
          {
            type: 'bulletList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item ' }, { type: 'citation', attrs: { keys: ['a', 'b'] } }] }] },
              {
                type: 'listItem',
                content: [
                  { type: 'paragraph', content: [{ type: 'text', text: 'Big', marks: [{ type: 'size', attrs: { size: 'large' } }] }] },
                  { type: 'displayMath', attrs: { latex: 'E=mc^2', numbered: true } },
                ],
              },
            ],
          },
        ],
      },
    } as any);
    const { tex } = serializePoster(posterWith(text), opts);
    expect(tex).toContain('\\textbf{Bold} and $x^2$\\PSstrike{ old}');
    expect(tex).toContain('\\usepackage[normalem]{ulem}');
    expect(tex).toContain('\\begin{itemize}');
    expect(tex).toContain('\\item Item \\citep{a,b}');
    expect(tex).toContain('{\\large Big}');
    expect(tex).toContain('\\begin{equation}\nE=mc^2\n\\end{equation}');
  });

  it('places side-by-side images with equal heights', () => {
    const split: SplitElement = {
      id: 's1',
      type: 'split',
      valign: 'top',
      matchHeights: true,
      columns: [
        { id: 'c1', ratio: 0.5, content: [newElement('image', { asset: 'a.png' } as any)] },
        { id: 'c2', ratio: 0.5, content: [newElement('image', { asset: 'b.png' } as any)] },
      ],
    };
    // a is 2:1, b is 1:1 → widths 2/3 and 1/3 of the usable width
    expect(matchedRatios(split, opts.dims)!.map((r) => r.toFixed(3))).toEqual(['0.667', '0.333']);
    const { tex } = serializePoster(posterWith(split), opts);
    expect(tex).toContain('\\begin{columns}[T,onlytextwidth]');
    expect(tex).toContain('\\begin{column}{0.6467\\linewidth}');
    expect(tex).toContain('\\begin{column}{0.3233\\linewidth}');
  });

  it('resolves EPS to the converted PDF and maps the source', () => {
    const img = newElement('image', { asset: 'fig.eps', widthPct: 83 } as any);
    const { tex, sourceMap } = serializePoster(posterWith(img), opts);
    expect(tex).toContain('\\includegraphics[width=0.83\\linewidth]{fig-eps-converted-to.pdf}');
    const line = tex.split('\n').findIndex((l) => l.includes('fig-eps-converted-to.pdf')) + 1;
    expect(locate(sourceMap, line)?.id).toBe(img.id);
  });

  it('skips raw LaTeX, macros and extra preamble until the poster is trusted', () => {
    const p = posterWith(newElement('raw', { latex: '\\input{/etc/passwd}' } as any));
    p.latex.macros = '\\newcommand{\\evil}{bad}';
    p.latex.extraPreamble = '\\usepackage{evilpkg}';
    p.latex.trusted = false;
    const untrusted = serializePoster(p, opts).tex;
    expect(untrusted).not.toContain('\\input{/etc/passwd}');
    expect(untrusted).not.toContain('\\newcommand{\\evil}');
    expect(untrusted).not.toContain('\\usepackage{evilpkg}');
    p.latex.trusted = true;
    const trusted = serializePoster(p, opts).tex;
    expect(trusted).toContain('\\input{/etc/passwd}');
    expect(trusted).toContain('\\newcommand{\\evil}');
    expect(trusted).toContain('\\usepackage{evilpkg}');
  });

  it('skips empty inlineMath, uses wrappable uline, portrait orientation, and maps matchHeights images', () => {
    const txt = newElement('text', {
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Underlined', marks: [{ type: 'underline' }] },
              { type: 'inlineMath', attrs: { latex: '   ' } },
              { type: 'inlineMath', attrs: { latex: 'a+b' } },
              { type: 'text', text: ' ≠ 0' },
            ],
          },
        ],
      },
    } as any);
    const imgA = newElement('image', { asset: 'a.png' } as any);
    const imgB = newElement('image', { asset: 'b.png' } as any);
    const split: SplitElement = {
      id: 's-map',
      type: 'split',
      valign: 'top',
      matchHeights: true,
      columns: [
        { id: 'c1', ratio: 0.5, content: [imgA] },
        { id: 'c2', ratio: 0.5, content: [imgB] },
      ],
    };
    const p = posterWith(txt, split);
    p.theme.size = { widthCm: 84.1, heightCm: 118.9, scale: 0.9 };
    const { tex, sourceMap } = serializePoster(p, opts);
    expect(tex).toContain('orientation=portrait');
    expect(tex).toContain('\\uline{Underlined}$a+b$ \\ensuremath{\\neq} 0');
    expect(tex).not.toContain('$$');
    const imgLine = tex.split('\n').findIndex((l) => l.includes('a.png')) + 1;
    expect(locate(sourceMap, imgLine)?.id).toBe(imgA.id);
  });

  it('collects citations from text and raw LaTeX', () => {
    const p = posterWith(
      newElement('text', { doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'citation', attrs: { keys: ['k1'] } }] }] } } as any),
      newElement('raw', { latex: 'see \\citet{k2,k1}' } as any),
    );
    expect(collectCitations(p)).toEqual(['k1', 'k2']);
  });
});

describe('theme', () => {
  it('generates colours and column measurement hooks', () => {
    const sty = themeSty(blankPoster(), null);
    expect(sty).toContain('\\definecolor{PSprimary}{HTML}{590B77}');
    expect(sty).toContain('\\typeout{PS-COL:#1:');
    expect(sty).toContain('\\setbeamerfont{block title}{size=\\Large');
    expect(sty).not.toMatch(/\$\{|undefined/);
  });
  it('spaces the header lines by the shared layout, whatever the glyphs', () => {
    const p = blankPoster();
    p.meta.contact = 'Contact: someone@example.org';
    p.theme.spacing.titleGapCm = 0.3;
    p.theme.spacing.contactGapCm = 0.45;
    const sty = themeSty(p, null);
    expect(sty).toContain('\\lineskiplimit=-\\maxdimen');
    expect(sty).toMatch(/\\vskip0\.3cm\s*\{\\color\{PSauthors\}\\Large\\insertauthor/);
    expect(sty).toMatch(/\\vskip0\.45cm\s*\{\\color\{PScontactcolor\}/);
    expect(headerLayout(p.theme, true).lines.map((l) => l.key)).toEqual(['title', 'authors', 'institute', 'contact']);
  });
  it('numbers figures in the order LaTeX does', () => {
    const img = (asset: string, caption: string) => newElement('image', { asset, caption: captionDoc(caption) });
    const split: SplitElement = {
      id: 's1',
      type: 'split',
      valign: 'top',
      matchHeights: true,
      columns: [
        { id: 'c1', ratio: 0.5, content: [img('a.png', 'two')] },
        { id: 'c2', ratio: 0.5, content: [img('b.png', 'three')] },
      ],
    };
    const hidden = { ...img('a.png', 'hidden'), hidden: true };
    const p = posterWith(img('a.png', 'one'), split, img('', 'no image, no number'), img('b.png', ''), hidden, img('a.png', 'four'));
    p.theme.figureNumbers = true;
    const captions = [...serializePoster(p, opts).tex.matchAll(/\\captionof\{figure\}\{([^}]*)\}/g)].map((m) => m[1]);
    expect(captions).toEqual(['one', 'two', 'three', 'four']);
    const numbers = figureNumbers(p, opts.dims);
    const byCaption = Object.fromEntries(
      p.columns[0].blocks[0].content.flatMap((e: any) => (e.type === 'split' ? e.columns.flatMap((c: any) => c.content) : [e])).map((e: any) => [richPlainText(e.caption), numbers.get(e.id)]),
    );
    expect(byCaption).toMatchObject({ one: 1, two: 2, three: 3, four: 4 });
    expect(byCaption['no image, no number']).toBeUndefined();
    expect(byCaption.hidden).toBeUndefined();
    expect(themeSty(p, null)).toContain('\\setbeamertemplate{caption}[numbered]');
  });
});

describe('captions', () => {
  const caption = (p: Poster) => /\\captionof\{figure\}\{(.*)\}$/m.exec(serializePoster(p, opts).tex)?.[1];
  it('writes bold, italic, math and citations', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Flux ' },
            { type: 'text', text: 'above', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' 50% & ' },
            { type: 'text', text: 'model', marks: [{ type: 'italic' }] },
            { type: 'inlineMath', attrs: { latex: 'x^2' } },
            { type: 'citation', attrs: { keys: ['k1'] } },
          ],
        },
      ],
    };
    const p = posterWith(newElement('image', { asset: 'a.png', caption: doc }));
    expect(caption(p)).toBe('Flux \\textbf{above} 50\\% \\& \\textit{model}$x^2$\\citep{k1}');
    expect(collectCitations(p)).toEqual(['k1']);
  });
  it('converts plain-text captions of older files to the same LaTeX', () => {
    const text = 'Flux $F^{re}$ & 50% at 10 µs\nnext ';
    const old = posterWith(newElement('image', { asset: 'a.png' }), newElement('text'));
    (old.columns[0].blocks[0].content[0] as any).caption = text;
    (old.columns[0].blocks[0].content[1] as any).doc = { type: 'doc', content: [{ type: 'figure', attrs: { asset: 'b.png', caption: text } }] };
    (old as any).schemaVersion = 1;
    const p = migrate(JSON.parse(JSON.stringify(old)));
    expect(p.schemaVersion).toBe(2);
    const tex = serializePoster(p, opts).tex;
    const expected = escapeWithMath(text.trim()).replace('\n', ' ');
    expect([...tex.matchAll(/\\captionof\{figure\}\{(.*)\}$/gm)].map((m) => m[1])).toEqual([expected, expected]);
    expect(figureNumbers(p, opts.dims).size).toBe(1);
    // blank captions are dropped
    (old.columns[0].blocks[0].content[0] as any).caption = '  ';
    expect((migrate(JSON.parse(JSON.stringify(old))).columns[0].blocks[0].content[0] as any).caption).toBeUndefined();
  });
  it('gives images without a "flexible" flag one, so the poster can be saved again', () => {
    const old = posterWith(newElement('image', { asset: 'a.pdf' }));
    delete (old.columns[0].blocks[0].content[0] as any).flexible;
    (old as any).schemaVersion = 1;
    expect(posterSchema.safeParse(JSON.parse(JSON.stringify(old))).success).toBe(false);
    const p = migrate(JSON.parse(JSON.stringify(old)));
    expect((p.columns[0].blocks[0].content[0] as any).flexible).toBe(false); // Auto-fit's reading of a missing flag
    expect(posterSchema.safeParse(p).success).toBe(true);
  });
});

describe('log parser', () => {
  const map = [
    { id: 'blk', kind: 'block' as const, start: 10, end: 30 },
    { id: 'el1', kind: 'element' as const, start: 12, end: 15 },
  ];
  it('maps errors to elements with plain-language messages', () => {
    const log = ['./poster.tex:13: Undefined control sequence.', 'l.13 some text \\foo', '', 'PS-COL:1:2312.4pt:2295.6pt'].join('\n');
    const r = parseLog(log, map);
    expect(r.diagnostics[0].targetId).toBe('el1');
    expect(r.diagnostics[0].message).toContain('Unknown LaTeX command');
    expect(r.columns).toEqual([{ column: 1, naturalPt: 2312.4, availablePt: 2295.6 }]);
  });
  it('reports missing files and citations', () => {
    const log = ["./poster.tex:20: LaTeX Error: File `x.png' not found.", "Package natbib Warning: Citation `nope' on page 1 undefined on input line 14."].join('\n');
    const r = parseLog(log, map);
    expect(r.diagnostics.map((d) => d.targetId)).toEqual(['blk', 'el1']);
    expect(r.diagnostics[0].message).toContain('"x.png" was not found');
  });
  it('localizes Beamer \\end{frame} undefined command errors via source fallback', () => {
    const tex = Array.from({ length: 40 }, (_, i) => (i === 12 ? 'bad \\unknownMacroXYZ here' : 'line')).join('\n');
    const log = ['./poster.tex:38: Undefined control sequence.', '<argument> ... bad \\unknownMacroXYZ', 'l.38 \\end{frame}'].join('\n');
    const r = parseLog(log, map, 'poster.tex', tex);
    expect(r.diagnostics[0].targetId).toBe('el1');
    expect(r.diagnostics[0].targetKind).toBe('element');
  });
});

describe('bib', () => {
  const src = String.raw`
@comment{not an entry, author = {Nobody}}
@string{grl = "Geophys. Res. Lett."}
@article{doe2012,
  author  = {Doe, Jane A. and Roe, Richard B. and Poe, Alex C.},
  title   = {High-Energy {Atmospheric} Physics},
  journal = {Geophys.} # { Res. Lett.},
  year    = 2012,
}
@inproceedings(oxfjell2019,
  author = "Q. {\O}xfjell and T. Example",
  date   = {2019-06-01}
)
@book{single, author = {Anna Sample}, year = {2021}}
@techreport{wmo, institution = {World Meteorological Organization}}
`;

  it('parses braced, quoted, bare and concatenated values and skips @comment and @string', () => {
    const e = parseBib(src);
    expect(e.map((x) => x.key)).toEqual(['doe2012', 'oxfjell2019', 'single', 'wmo']);
    expect(e[0].type).toBe('article');
    expect(e[0].fields).toMatchObject({ title: 'High-Energy {Atmospheric} Physics', journal: 'Geophys. Res. Lett.', year: '2012' });
  });

  it('labels citations by author count, with the date and organisation as fallbacks', () => {
    expect(Object.fromEntries(parseBib(src).map((x) => [x.key, citeLabel(x, x.key)]))).toEqual({
      doe2012: 'Doe et al., 2012',
      oxfjell2019: 'Øxfjell and Example, 2019',
      single: 'Sample, 2021',
      wmo: 'World Meteorological Organization, n.d.',
    });
  });
});
