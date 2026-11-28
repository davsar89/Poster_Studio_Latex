/**
 * Importer tests: small synthetic posters, zip handling, and the defaults taken from the default template.
 * Run: npx vitest run server/test/importer.test.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { PT_CM, walkElements, type Poster } from '@ps/shared';

// Projects go to a temp dir: must be set before any server module is loaded.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-import-'));
process.env.POSTER_PROJECTS_DIR = tmp;
process.env.POSTER_USER_TEMPLATES_DIR = path.join(tmp, '.user-templates');
const { convertProject, importPoster } = await import('../src/import/importer.js');
const { Vfs } = await import('../src/import/files.js');
const { DEFAULT_TEMPLATE } = await import('../src/projects.js');
// KEEP_IMPORT_TEST=1 keeps the imported projects for inspection
afterAll(() => {
  if (!process.env.KEEP_IMPORT_TEST) fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
});

const here = path.dirname(fileURLToPath(import.meta.url));

const load = (slug: string): Poster => JSON.parse(fs.readFileSync(path.join(tmp, slug, 'poster.json'), 'utf8'));


describe('synthetic posters', () => {
  const poster = (body: string, preamble = '') =>
    String.raw`\documentclass{beamer}
\usepackage[orientation=portrait,size=a1,scale=1.2]{beamerposter}
\definecolor{accent}{HTML}{CC3300}
${preamble}
\title{Small \textit{test}}
\author{A. One\textsuperscript{1,2} \and \underline{B. Two}\textsuperscript{2}}
\institute{\textsuperscript{1}Uni A \quad \textsuperscript{2}Uni B}
\begin{document}
\begin{frame}
\begin{columns}[t]
\begin{column}{.48\linewidth}
${body}
\end{column}
\begin{column}{.48\linewidth}
\begin{alertblock}{Second} Text.\end{alertblock}
\end{column}
\end{columns}
\end{frame}
\end{document}
`;
  const zip = (files: Record<string, string>) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));

  it('maps text formatting, keeps unknown LaTeX raw, and reads a zip', async () => {
    const body = String.raw`\begin{exampleblock}{Results $\alpha$}
Some \textbf{bold \emph{and italic}} text with \textcolor{accent}{colour}, 10\% -- and a \sout{strike}.
Math $E=mc^2$ and \cite{k1, k2}\\ next line~here \url{https://example.org}.

\vspace{2em}
\begin{tabular}{cc} a & b \end{tabular}
\begin{enumerate}
  \item First \footnote{note}
  \item Second {\large big}
\end{enumerate}
\begin{figure}
  \centering
  \includegraphics[width=6cm]{img/pic}
  \caption{A \textbf{bold} picture of $x$}
\end{figure}
\end{exampleblock}`;
    const report = await importPoster([{ path: 'poster.zip', data: zip({ 'p/main.tex': poster(body), 'p/img/pic.png': 'not really a png', 'p/notes.txt': 'x' }) }], undefined, 'Synthetic');
    expect(report.slug).toBe('synthetic');
    const p = load(report.slug);
    expect(p.theme.size).toEqual({ widthCm: 59.4, heightCm: 84.1, scale: 0.8485 });
    expect(p.meta.title).toBe('Small test');
    expect(p.meta.authors).toEqual([
      expect.objectContaining({ name: 'A. One', affiliations: [1, 2], presenting: false }),
      expect.objectContaining({ name: 'B. Two', affiliations: [2], presenting: true }),
    ]);
    expect(p.meta.affiliations).toEqual(['Uni A', 'Uni B']);
    const block = p.columns[0].blocks[0];
    expect(block).toMatchObject({ title: 'Results $\\alpha$', variant: 'highlight' });
    expect(p.columns[1].blocks[0].variant).toBe('alert');
    const types = block.content.map((e) => e.type);
    expect(types).toEqual(['text', 'spacer', 'raw', 'text', 'image']);
    const text = JSON.stringify(block.content[0]);
    expect(text).toContain('"bold"');
    expect(text).toContain('"#cc3300"');
    expect(text).toContain('10% – and a ');
    expect(text).toContain('{"type":"text","text":"strike","marks":[{"type":"strike"}]}');
    expect(text).toContain('"keys":["k1","k2"]');
    expect(text).toContain('"hardBreak"');
    expect(text).toContain('next line\u00a0here');
    expect(text).toContain('"href":"https://example.org"');
    expect(block.content[1]).toMatchObject({ type: 'spacer' });
    expect((block.content[2] as any).latex).toBe('\\begin{tabular}{cc} a & b \\end{tabular}');
    expect(block.content[3]).toMatchObject({ type: 'text' });
    expect(JSON.stringify(block.content[3])).toContain('orderedList');
    // captions keep their formatting
    expect(block.content[4]).toMatchObject({ type: 'image', asset: 'pic.png' });
    expect((block.content[4] as any).caption).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'A ' },
            { type: 'text', text: 'bold ', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'picture of ' },
            { type: 'inlineMath', attrs: { latex: 'x' } },
          ],
        },
      ],
    });
    expect((block.content[4] as any).widthPct).toBeCloseTo((6 / (59.4 * 0.48)) * 100, 0);
    expect(report.raw.length).toBe(2); // tabular, \footnote (\sout is converted to strikethrough)
    expect(fs.existsSync(path.join(tmp, report.slug, 'source', 'notes.txt'))).toBe(true);
  });

  it('handles \\input, \\graphicspath, a local theme, several rows, Latin-1 and raw parts', async () => {
    const main = String.raw`\documentclass[final]{beamer}
\usepackage[size=a0,scale=1.4]{beamerposter}
\usetheme{Custom}
\usepackage{tikz}
\usepackage[numbers]{natbib}
\graphicspath{{figs/}}
\newcommand{\project}{\textsc{Foo}}
\newcommand{\version}{2.1}
\title{Caf\'e posters}
\author{Ann Example\inst{1} and Bob Sample\inst{2}}
\institute{\inst{1}First Lab, Zürich \and \inst{2}Second Lab}
\begin{document}
\begin{frame}[t]
\begin{columns}[t,onlytextwidth]
\begin{column}{.5\textwidth}
\input{sections/intro}
\end{column}
\begin{column}{.5\textwidth}
\begin{block}{Two}
\begin{description}
\item[Term] Definition with version \version.
\end{description}
\begin{align}
a &= b \\
c &= d
\end{align}
\begin{tikzpicture}\draw (0,0) -- (1,1);\end{tikzpicture}
\end{block}
\end{column}
\end{columns}
\begin{columns}
\begin{column}{.3\textwidth}\begin{block}{Bottom}Footer text \project.\end{block}\end{column}
\end{columns}
\end{frame}
\end{document}
`;
    const intro = String.raw`\begin{block}{Intro}
\includegraphics[width=.45\linewidth]{a}\hfill\includegraphics[width=.45\linewidth]{b.jpg}

Text \citet{x}.
\end{block}`;
    const sty = String.raw`\definecolor{myblue}{RGB}{0,51,102}
\setbeamercolor{block title}{bg=myblue!80!black, fg=white}
\setbeamercolor{structure}{fg=myblue}
\setbeamertemplate{footline}{}
\setbeamercolor{background canvas}{bg=myblue!5}`;
    const files = [
      { path: 'main.tex', data: Buffer.from(main, 'latin1') },
      { path: 'sections/intro.tex', data: Buffer.from(intro) },
      { path: 'beamerthemeCustom.sty', data: Buffer.from(sty) },
      { path: 'figs/a.png', data: Buffer.from('png') },
      { path: 'figs/b.jpg', data: Buffer.from('jpg') },
    ];
    const report = await importPoster(files, 'main.tex');
    const p = load(report.slug);
    expect(p.meta.title).toBe('Café posters');
    expect(p.meta.authors.map((a) => [a.name, a.affiliations])).toEqual([
      ['Ann Example', [1]],
      ['Bob Sample', [2]],
    ]);
    expect(p.meta.affiliations).toEqual(['First Lab, Zürich', 'Second Lab']);
    expect(p.theme.size).toEqual({ widthCm: 84.1, heightCm: 118.9, scale: 1.4 });
    expect(p.theme.colors).toMatchObject({ primary: '#003366', secondary: '#002952', blockTitleText: '#ffffff' });
    expect(p.theme.background).toEqual({ type: 'solid', color: '#f2f5f7', asset: '' });
    expect(p.theme.footer.show).toBe(false);
    expect(p.latex.citeCommand).toBe('citet');
    expect(p.latex.extraPreamble).toContain('\\usepackage{tikz}');
    expect(p.latex.extraPreamble).toContain('\\setcitestyle{numbers}');

    expect(p.columns).toHaveLength(2);
    expect(p.columns[0].blocks.map((b) => b.title)).toEqual(['Intro', 'Bottom']);
    expect(report.warnings.some((w) => /several rows/.test(w))).toBe(true);
    const intro0 = p.columns[0].blocks[0].content;
    expect(intro0[0]).toMatchObject({ type: 'split', matchHeights: false });
    expect((intro0[0] as any).columns.map((c: any) => [c.ratio, c.content[0].asset])).toEqual([
      [0.5, 'a.png'],
      [0.5, 'b.jpg'],
    ]);
    expect(JSON.stringify(intro0[1])).toContain('"keys":["x"]');

    const two = p.columns[1].blocks[0].content;
    expect(two.map((e) => e.type)).toEqual(['text', 'equation', 'raw']);
    expect(JSON.stringify(two[0])).toContain('Definition with version 2.1.');
    expect(JSON.stringify(two[0])).toMatch(/"text":"Term ?","marks":\[\{"type":"bold"\}\]/);
    expect(two[1]).toMatchObject({ numbered: true, latex: '\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}' });
    expect((two[2] as any).latex).toContain('\\begin{tikzpicture}');
    expect(JSON.stringify(p.columns[0].blocks[1])).toContain('\\\\project{}');
    expect(report.raw.map((r) => r.label)).toEqual(['Inline LaTeX: \\project{}', 'Unsupported environment: tikzpicture']);
  });

  it('rejects unsafe paths (zip-slip) without creating a project', async () => {
    const before = fs.readdirSync(tmp).length;
    const evil = zip({ '../evil.tex': poster('x'), 'ok.tex': poster('y') });
    await expect(importPoster([{ path: 'up.zip', data: evil }])).rejects.toThrow(/Unsafe path/);
    await expect(importPoster([{ path: 'a/../../main.tex', data: Buffer.from(poster('x')) }])).rejects.toThrow(/Unsafe path/);
    await expect(importPoster([{ path: '/etc/main.tex', data: Buffer.from(poster('x')) }])).rejects.toThrow(/Unsafe absolute path/);
    await expect(importPoster([{ path: 'C:\\temp\\main.tex', data: Buffer.from(poster('x')) }])).rejects.toThrow(/Unsafe absolute path/);
    expect(fs.readdirSync(tmp).length).toBe(before);
  });

  it('fails clearly when there is no main .tex', async () => {
    await expect(importPoster([{ path: 'readme.txt', data: Buffer.from('hello') }])).rejects.toThrow(/No main \.tex/);
  });
});

describe('defaults from the default template', () => {
  const doc = (preamble: string, title: string) => String.raw`\documentclass{beamer}
${preamble}
\title{${title}}
\author{A. One}
\institute{Uni A}
\begin{document}
\begin{frame}
\begin{block}{Only}Text.\end{block}
\end{frame}
\end{document}
`;
  const tpl: Poster = JSON.parse(fs.readFileSync(path.join(here, '../../templates', DEFAULT_TEMPLATE, 'poster.json'), 'utf8'));
  /** The default template with header artwork, as a template such as agu26-style has. */
  const withArtwork = (): Poster => {
    const base = structuredClone(tpl);
    base.theme.background = { type: 'image', color: '#ffffff', asset: 'band.png' };
    base.theme.colors.contact = '#ffffff';
    return base;
  };
  const convert = (tex: string, base: Poster) => {
    const warnings: string[] = [];
    const r = convertProject(new Vfs(new Map([['main.tex', Buffer.from(tex)]])), 'main.tex', warnings, base);
    return { ...r, warnings };
  };

  it('gives a .tex without page size the template page and theme', async () => {
    const report = await importPoster([{ path: 'main.tex', data: Buffer.from(doc('', 'One line')) }]);
    const p = load(report.slug);
    expect(p.theme.size).toEqual(tpl.theme.size);
    expect(p.theme.titleSizePt).toBe(tpl.theme.titleSizePt);
    expect(p.theme.colors).toEqual({ ...tpl.theme.colors, contact: tpl.theme.colors.primary });
    expect(p.theme.background.type).toBe(tpl.theme.background.type);
  });

  it('gives a page of the same shape the header artwork, with the contact line kept on its bar', () => {
    const base = withArtwork();
    const r = convert(doc('', 'One line'), base);
    expect(r.artwork).toBe('band.png');
    expect(r.poster.theme.background).toEqual(base.theme.background);
    expect(r.warnings.join(' ')).toContain('header artwork comes from the default template');
    // one title line less than the base: the contact line moves down by one title line, onto the bar
    expect(base.meta.title.split('\n')).toHaveLength(2);
    expect(r.poster.theme.spacing.contactGapCm).toBeCloseTo(base.theme.spacing.contactGapCm + base.theme.titleSizePt * PT_CM, 2);
  });

  it('keeps the template theme but not its artwork on a page of another shape', () => {
    const base = withArtwork();
    const r = convert(doc('\\usepackage[orientation=portrait,size=a0]{beamerposter}', 'Portrait'), base);
    expect(r.poster.theme.size.heightCm).toBeGreaterThan(r.poster.theme.size.widthCm);
    expect(r.artwork).toBeNull();
    expect(r.poster.theme.background.type).toBe('none');
    expect(r.poster.theme.colors.contact).toBe(base.theme.colors.primary);
    expect(r.poster.theme.titleSizePt).toBe(base.theme.titleSizePt);
  });

  it('creates Blank posters with the template look', async () => {
    const { createProject } = await import('../src/projects.js');
    const slug = await createProject('Blank test', null);
    const p = load(slug);
    const noContactGap = (th: Poster['theme']) => ({ ...th, spacing: { ...th.spacing, contactGapCm: 0 } });
    expect(noContactGap(p.theme)).toEqual(noContactGap(tpl.theme));
    expect(p.columns.map((c) => c.width)).toEqual(tpl.columns.map((c) => c.width));
  });

  it('makes posters from a read-only template writable', async () => {
    const { createProject } = await import('../src/projects.js');
    const src = path.join(here, '../../templates', DEFAULT_TEMPLATE);
    const ro = path.join(tmp, '.user-templates', 'read-only');
    fs.cpSync(src, ro, { recursive: true });
    const lock = (p: string): void => {
      if (fs.statSync(p).isDirectory()) fs.readdirSync(p).forEach((f) => lock(path.join(p, f)));
      fs.chmodSync(p, fs.statSync(p).isDirectory() ? 0o555 : 0o444);
    };
    lock(ro);
    const slug = await createProject('From read-only', 'read-only');
    for (const f of ['poster.json', 'refs.bib', 'assets', path.join('assets', 'figure_plot.png')]) {
      expect(() => fs.accessSync(path.join(tmp, slug, f), fs.constants.W_OK), f).not.toThrow();
    }
    const unlock = (p: string): void => {
      fs.chmodSync(p, fs.statSync(p).isDirectory() ? 0o755 : 0o644);
      if (fs.statSync(p).isDirectory()) fs.readdirSync(p).forEach((f) => unlock(path.join(p, f)));
    };
    unlock(ro);
  });

  it('creates a poster from every built-in template with its assets', async () => {
    const { createProject, listTemplates } = await import('../src/projects.js');
    const templates = await listTemplates();
    expect(templates[0].id).toBe(DEFAULT_TEMPLATE);
    for (const t of templates.filter((x) => !x.custom)) {
      const slug = await createProject(`from ${t.id}`, t.id);
      const p = load(slug);
      const used = new Set<string>([...p.meta.logos.left, ...p.meta.logos.right].map((l) => l.asset));
      if (p.theme.background.type === 'image') used.add(p.theme.background.asset);
      walkElements(p, (el) => {
        if (el.type === 'image') used.add(el.asset);
      });
      for (const a of used) expect(fs.existsSync(path.join(tmp, slug, 'assets', a)), `${t.id}: ${a}`).toBe(true);
      expect(fs.existsSync(path.join(tmp, slug, 'template.json'))).toBe(false);
    }
  });
});
