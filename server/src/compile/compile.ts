import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { collectCitations, walkElements, walkRich, type AssetDims, type Poster } from '@ps/shared';
import { projectDir } from '../paths.js';
import { loadPoster, findBst, bibPath } from '../projects.js';
import { assetInfo, ensureDraftCopy, ensureLatexFile } from '../assets.js';
import { serializePoster, type SourceRange } from '../latex/serialize.js';
import { themeSty } from '../latex/theme.js';
import { parseLog, type ColumnMeasure, type Diagnostic } from './log.js';
import { run } from '../tools.js';

export type CompileMode = 'draft' | 'final';

export interface CompileStatus {
  state: 'idle' | 'queued' | 'running' | 'done' | 'failed';
  mode: CompileMode;
  revision: string;
  step?: string;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  diagnostics: Diagnostic[];
  columns: ColumnMeasure[];
  /** Revision of the last successfully produced PDF for this mode. */
  pdfRevision?: string;
  pdfUpdated?: number;
}

export const events = new EventEmitter();
events.setMaxListeners(100);

interface Job {
  slug: string;
  mode: CompileMode;
  revision: string;
}

const status = new Map<string, CompileStatus>();
const running = new Set<string>();
const pending = new Map<string, Job>();

const key = (slug: string, mode: CompileMode) => `${slug}:${mode}`;

export function getStatus(slug: string, mode: CompileMode): CompileStatus {
  const k = key(slug, mode);
  if (!status.has(k)) {
    // Restore last result from disk (after a server restart)
    const f = path.join(projectDir(slug), 'build', mode, 'result.json');
    let s: CompileStatus = { state: 'idle', mode, revision: '', diagnostics: [], columns: [] };
    try {
      s = { ...JSON.parse(fs.readFileSync(f, 'utf8')), state: 'idle' };
    } catch {
      /* none yet */
    }
    status.set(k, s);
  }
  const cur = status.get(k)!;
  if ((cur.pdfRevision || cur.pdfUpdated) && !fs.existsSync(pdfPath(slug, mode))) {
    const cleaned: CompileStatus = { ...cur, pdfRevision: undefined, pdfUpdated: undefined };
    status.set(k, cleaned);
    return cleaned;
  }
  return cur;
}

function update(slug: string, mode: CompileMode, patch: Partial<CompileStatus>) {
  const s = { ...getStatus(slug, mode), ...patch };
  status.set(key(slug, mode), s);
  events.emit('status', slug, s);
}

export function requestCompile(slug: string, mode: CompileMode, revision: string) {
  const k = key(slug, mode);
  pending.set(k, { slug, mode, revision });
  if (running.has(k)) {
    update(slug, mode, { state: 'running', step: 'Will recompile with your latest changes…' });
    return;
  }
  void drain(k);
}

async function drain(k: string) {
  while (pending.has(k)) {
    const job = pending.get(k)!;
    pending.delete(k);
    running.add(k);
    try {
      await compileJob(job);
    } catch (err) {
      update(job.slug, job.mode, {
        state: 'failed',
        step: undefined,
        finishedAt: Date.now(),
        diagnostics: [{ severity: 'error', message: String((err as Error)?.message ?? err), detail: String((err as Error)?.stack ?? '') }],
      });
    } finally {
      running.delete(k);
    }
  }
}

function hash(...parts: (string | Buffer)[]) {
  const h = crypto.createHash('sha1');
  for (const p of parts) h.update(p);
  return h.digest('hex');
}

async function writeIfChanged(file: string, content: string | Buffer) {
  const old = await fsp.readFile(file).catch(() => null);
  if (old && Buffer.compare(old, Buffer.from(content)) === 0) return false;
  await fsp.writeFile(file, content);
  return true;
}

export interface BuildFiles {
  tex: string;
  sty: string;
  sourceMap: SourceRange[];
  usedAssets: string[];
  latexFiles: Record<string, string>;
  bst: string | null;
  hasBib: boolean;
}

/** Collect every asset referenced by the poster. */
export function usedAssets(poster: Poster): string[] {
  const set = new Set<string>();
  if (poster.theme.background.type === 'image' && poster.theme.background.asset) set.add(poster.theme.background.asset);
  for (const l of [...(poster.meta.logos?.left ?? []), ...(poster.meta.logos?.right ?? [])]) if (l.asset) set.add(l.asset);
  walkElements(poster, (el) => {
    if (el.type === 'image' && el.asset) set.add(el.asset);
    if (el.type === 'text')
      walkRich(el.doc, (n) => {
        if (n.type === 'figure' && n.attrs?.asset) set.add(n.attrs.asset);
      });
  });
  return [...set];
}

/** Generate poster.tex + theme for a mode. graphicsPaths are relative to the build dir. */
export async function generate(slug: string, poster: Poster, graphicsPaths: string[]): Promise<BuildFiles> {
  const assets = usedAssets(poster);
  const dims: Record<string, AssetDims> = {};
  const latexFiles: Record<string, string> = {};
  for (const a of assets) {
    try {
      latexFiles[a] = await ensureLatexFile(slug, a);
      const info = await assetInfo(slug, a);
      dims[a] = { width: info.width, height: info.height };
    } catch {
      latexFiles[a] = a; // missing file: LaTeX reports it, mapped to the element
    }
  }
  const bib = await fsp.readFile(bibPath(slug), 'utf8').catch(() => '');
  const hasBib = /@\w+\s*[{(]/.test(bib);
  const { tex, sourceMap } = serializePoster(poster, {
    graphicsPaths,
    resolveAsset: (a) => latexFiles[a] ?? a,
    dims,
    bibName: 'refs',
    hasBib,
  });
  const bg = poster.theme.background.type === 'image' && poster.theme.background.asset ? latexFiles[poster.theme.background.asset] : null;
  const sty = themeSty(poster, bg ?? null, dims);
  return { tex, sty, sourceMap, usedAssets: assets, latexFiles, bst: findBst(slug, poster.latex.bibStyle), hasBib };
}

async function compileJob(job: Job) {
  const { slug, mode, revision } = job;
  const started = Date.now();
  update(slug, mode, { state: 'running', revision, startedAt: started, step: 'Preparing files…', diagnostics: [] });

  const pdir = projectDir(slug);
  const bdir = path.join(pdir, 'build', mode);
  await fsp.mkdir(bdir, { recursive: true });
  const poster = await loadPoster(slug);

  const assetsRel = '../../assets/';
  const graphicsPaths = mode === 'draft' ? ['draft-assets/', assetsRel] : [assetsRel];
  const files = await generate(slug, poster, graphicsPaths);

  if (mode === 'draft') {
    update(slug, mode, { step: 'Preparing preview images…' });
    for (const a of files.usedAssets) await ensureDraftCopy(slug, files.latexFiles[a] ?? a, path.join(bdir, 'draft-assets')).catch(() => false);
  }

  await writeIfChanged(path.join(bdir, 'poster.tex'), files.tex);
  await writeIfChanged(path.join(bdir, 'beamerthemePosterStudio.sty'), files.sty);
  await fsp.writeFile(path.join(bdir, 'sourcemap.json'), JSON.stringify(files.sourceMap));
  const bibText = await fsp.readFile(bibPath(slug)).catch(() => Buffer.from(''));
  await writeIfChanged(path.join(bdir, 'refs.bib'), bibText);
  let bstText = Buffer.from('');
  if (files.bst) {
    bstText = await fsp.readFile(files.bst);
    await writeIfChanged(path.join(bdir, path.basename(files.bst)), bstText);
  }

  const pdflatexArgs = [
    '-interaction=nonstopmode',
    '-halt-on-error',
    '-file-line-error',
    '-synctex=1',
    '-no-shell-escape',
    ...(process.platform === 'win32' ? ['--enable-installer'] : []),
    '-max-print-line=1000',
    'poster.tex',
  ];
  const pdflatex = async (pass: number) => {
    update(slug, mode, { step: `Typesetting (pass ${pass})…` });
    const r = await run('pdflatex', pdflatexArgs, { cwd: bdir, timeoutMs: 6 * 60_000 });
    const log = await fsp.readFile(path.join(bdir, 'poster.log'), 'latin1').catch(() => r.stdout);
    return { r, log, parsed: parseLog(log, files.sourceMap, 'poster.tex', files.tex) };
  };

  let pass = 1;
  let res = await pdflatex(pass);
  const extraDiags: Diagnostic[] = [];
  const ok = () => res.r.code === 0 && !res.parsed.diagnostics.some((d) => d.severity === 'error');

  if (ok()) {
    // bibtex only when citations, the .bib or the .bst changed
    const aux = await fsp.readFile(path.join(bdir, 'poster.aux'), 'utf8').catch(() => '');
    const citeLines = aux
      .split('\n')
      .filter((l) => /^\\(citation|bibdata|bibstyle)/.test(l))
      .join('\n');
    const bibHash = hash(citeLines, bibText, bstText);
    const hashFile = path.join(bdir, '.bibhash');
    const prev = await fsp.readFile(hashFile, 'utf8').catch(() => '');
    let ranBibtex = false;
    if (/\\bibdata/.test(citeLines) && (prev !== bibHash || !fs.existsSync(path.join(bdir, 'poster.bbl')))) {
      update(slug, mode, { step: 'Processing references…' });
      const b = await run('bibtex', ['poster'], { cwd: bdir, timeoutMs: 120_000 });
      await fsp.writeFile(hashFile, bibHash);
      ranBibtex = true;
      if (b.code !== 0 && b.code !== 1) {
        extraDiags.push({ severity: 'warning', message: 'BibTeX reported problems with refs.bib.', detail: b.stdout.slice(-2000) });
      }
    }
    let extra = ranBibtex ? 2 : res.parsed.rerun ? 1 : 0;
    while (extra-- > 0 && pass < 4 && ok()) {
      res = await pdflatex(++pass);
      if (res.parsed.rerun && extra === 0 && pass < 4) extra = 1;
    }
  }

  const success = ok() && fs.existsSync(path.join(bdir, 'poster.pdf'));
  const diagnostics = [...res.parsed.diagnostics, ...extraDiags];
  if (!success && !diagnostics.some((d) => d.severity === 'error'))
    diagnostics.unshift({
      severity: 'error',
      message: res.r.timedOut ? 'LaTeX took too long and was stopped.' : 'LaTeX could not produce the PDF.',
      detail: (res.r.stdout || res.r.stderr).slice(-3000),
    });

  const final: Partial<CompileStatus> = {
    state: success ? 'done' : 'failed',
    step: undefined,
    finishedAt: Date.now(),
    durationMs: Date.now() - started,
    diagnostics,
    columns: res.parsed.columns,
    revision,
  };
  if (success) {
    // Publish: copy to a stable name so a later failing compile never destroys the last good PDF.
    await fsp.copyFile(path.join(bdir, 'poster.pdf'), path.join(pdir, 'build', `poster-${mode}.pdf`));
    final.pdfRevision = revision;
    final.pdfUpdated = Date.now();
    void makeThumb(slug, mode);
  }
  // Persist first, then notify: listeners (e.g. the CLI) may exit as soon as they hear "done".
  const { state: _state, ...persist } = { ...getStatus(slug, mode), ...final };
  await fsp.writeFile(path.join(bdir, 'result.json'), JSON.stringify(persist));
  update(slug, mode, final);
}

async function makeThumb(slug: string, mode: CompileMode) {
  const pdir = projectDir(slug);
  for (const gs of ['mgs', 'gswin64c', 'gs']) {
    const r = await run(
      gs,
      ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=png16m', '-r10', `-sOutputFile=${path.join(pdir, 'build', 'thumb.png')}`, path.join(pdir, 'build', `poster-${mode}.pdf`)],
      { timeoutMs: 60_000 },
    );
    if (r.code !== -1) return;
  }
}

export function pdfPath(slug: string, mode: CompileMode) {
  return path.join(projectDir(slug), 'build', `poster-${mode}.pdf`);
}

export function citationsUsed(poster: Poster) {
  return collectCitations(poster);
}
