import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { zip, zipSync, strToU8, type Zippable } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { loadPoster, bibPath } from './projects.js';
import { assetPath, EDITOR_ROOT, HttpError, projectDir } from './paths.js';
import { generate, pdfPath, type CompileMode } from './compile/compile.js';
import { ghostscript } from './assets.js';
import { run } from './tools.js';

/** The generated poster.tex as it would be exported (graphics in assets/). */
export async function generatedTex(slug: string): Promise<string> {
  const poster = await loadPoster(slug);
  return (await generate(slug, poster, ['assets/'])).tex;
}

/** Standalone LaTeX project that compiles in TeXstudio/Overleaf: tex + theme + bib + bst + used images. */
export async function exportZip(slug: string): Promise<Buffer> {
  const poster = await loadPoster(slug);
  const files = await generate(slug, poster, ['assets/']);
  const entries: Record<string, Uint8Array> = {
    'poster.tex': strToU8(files.tex),
    'beamerthemePosterStudio.sty': strToU8(files.sty),
    'README.txt': strToU8(
      'Exported from Poster Studio.\n\nCompile with:\n  pdflatex poster\n  bibtex poster\n  pdflatex poster\n  pdflatex poster\n',
    ),
  };
  const bib = await fsp.readFile(bibPath(slug)).catch(() => null);
  if (bib) entries['refs.bib'] = bib;
  if (files.bst) entries[path.basename(files.bst)] = await fsp.readFile(files.bst);
  for (const a of files.usedAssets) {
    const f = files.latexFiles[a] ?? a;
    const data = await fsp.readFile(assetPath(slug, f)).catch(() => null);
    if (data) entries[`assets/${f}`] = data;
    if (f !== a) {
      const orig = await fsp.readFile(assetPath(slug, a)).catch(() => null);
      if (orig) entries[`assets/${a}`] = orig;
    }
  }
  return Buffer.from(zipSync(entries, { level: 6 }));
}

/** Portable editor source plus the complete editable project; dependencies are installed on the destination OS. */
export async function exportStandaloneZip(slug: string): Promise<Buffer> {
  await loadPoster(slug);
  if (!fs.existsSync(path.join(EDITOR_ROOT, 'server', 'src'))) {
    throw new HttpError(501, 'Standalone editor ZIP export requires the source repository. Use "LaTeX project (.zip)" or copy the project folder instead.');
  }
  const entries: Zippable = {};
  const root = 'poster-studio';
  for (const relative of [
    'package.json', 'package-lock.json', 'START-HERE.txt', 'start-editor.bat', 'start-editor.sh',
    'shared/package.json', 'shared/src',
    'server/package.json', 'server/tsconfig.json', 'server/src', 'server/resources',
    'web/package.json', 'web/tsconfig.json', 'web/index.html', 'web/vite.config.ts', 'web/src', 'web/public',
    'templates',
  ]) {
    await addToZip(entries, path.join(EDITOR_ROOT, relative), `${root}/${relative}`);
  }
  const dir = projectDir(slug);
  for (const name of await fsp.readdir(dir)) {
    // PDFs, LaTeX intermediate files and image previews are regenerated on the destination.
    if (name !== 'build') await addToZip(entries, path.join(dir, name), `${root}/projects/${slug}/${name}`);
  }
  return new Promise((resolve, reject) => {
    zip(entries, { level: 6 }, (err, data) => err ? reject(err) : resolve(Buffer.from(data)));
  });
}

async function addToZip(entries: Zippable, file: string, archivePath: string): Promise<void> {
  const stat = await fsp.lstat(file);
  if (stat.isDirectory()) {
    entries[`${archivePath}/`] = new Uint8Array();
    for (const name of await fsp.readdir(file)) await addToZip(entries, path.join(file, name), `${archivePath}/${name}`);
  } else if (stat.isFile()) {
    entries[archivePath] = [await fsp.readFile(file), { os: 3, attrs: (file.endsWith('.sh') ? 0o100755 : 0o100644) << 16 }];
  } else {
    throw new HttpError(400, `Cannot package ${archivePath}: copy linked files into the project before exporting.`);
  }
}

/** Add a white margin around the poster (as `pdfcrop --margins` did), without recompiling. */
export async function exportPdfWithMargins(slug: string, mode: CompileMode, marginCm: number): Promise<Buffer> {
  const src = await fsp.readFile(pdfPath(slug, mode)).catch(() => null);
  if (!src) throw new HttpError(404, 'No PDF yet. Compile first.');
  const m = Math.max(0, Math.min(20, marginCm)) * (72 / 2.54);
  const doc = await PDFDocument.load(src);
  const out = await PDFDocument.create();
  const [embedded] = await out.embedPdf(doc, [0]);
  const page = out.addPage([embedded.width + 2 * m, embedded.height + 2 * m]);
  page.drawPage(embedded, { x: m, y: m });
  return Buffer.from(await out.save());
}

/** Render the compiled PDF to a high-resolution PNG (for slides, portals, or sharing). */
export async function exportPosterPng(slug: string, mode: CompileMode, dpi = 150): Promise<Buffer> {
  const src = pdfPath(slug, mode);
  if (!fs.existsSync(src)) throw new HttpError(404, 'No PDF yet. Compile first.');
  const gs = await ghostscript();
  if (!gs) throw new HttpError(501, 'Ghostscript (gs / mgs) is required to export PNG images.');
  const resDpi = Math.max(50, Math.min(300, Math.round(Number.isFinite(dpi) ? dpi : 150)));
  const tmp = path.join(os.tmpdir(), `ps-export-${process.pid}-${Date.now()}.png`);
  try {
    const r = await run(
      gs,
      ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-dFirstPage=1', '-dLastPage=1', '-sDEVICE=png16m', `-r${resDpi}`, `-sOutputFile=${tmp}`, src],
      { timeoutMs: 120_000 },
    );
    if (r.code !== 0 || !fs.existsSync(tmp)) throw new HttpError(500, `PNG export failed: ${r.stderr || r.stdout}`);
    return await fsp.readFile(tmp);
  } finally {
    await fsp.rm(tmp, { force: true }).catch(() => {});
  }
}
