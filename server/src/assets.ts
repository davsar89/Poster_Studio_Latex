import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { assetPath, projectDir, HttpError } from './paths.js';
import { GHOSTSCRIPT_NAMES, probe, run } from './tools.js';
import { safeFileName } from './latex/escape.js';

export interface AssetInfo {
  name: string;
  size: number;
  kind: 'raster' | 'vector';
  ext: string;
  width: number; // px for raster, pt for vector
  height: number;
  mtime: number;
}

export const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.pdf', '.eps', '.svg', '.gif', '.webp', '.tif', '.tiff'];
/** Formats pdflatex can include directly. */
const LATEX_NATIVE = ['.png', '.jpg', '.jpeg', '.pdf'];

const metaCache = new Map<string, { mtime: number; info: AssetInfo }>();

function ext(name: string) {
  return path.extname(name).toLowerCase();
}

export function epsPdfName(name: string) {
  return name.replace(/\.eps$/i, '') + '-eps-converted-to.pdf';
}
function convertedName(name: string) {
  const e = ext(name);
  if (e === '.eps') return epsPdfName(name);
  if (LATEX_NATIVE.includes(e)) return name;
  return name.replace(/\.[^.]+$/, '') + '-converted.png';
}

/** Hidden helper files (converted EPS etc.) are not shown in the asset library. */
export function isHelperFile(name: string) {
  return /-eps-converted-to\.pdf$/i.test(name) || /-converted\.png$/i.test(name);
}

export async function ghostscript(): Promise<string | null> {
  for (const c of GHOSTSCRIPT_NAMES) if ((await probe(c, ['--version'])).found) return c;
  return null;
}

async function pdfSize(file: string): Promise<{ width: number; height: number }> {
  const doc = await PDFDocument.load(await fsp.readFile(file), { ignoreEncryption: true, updateMetadata: false });
  const page = doc.getPage(0);
  const { width, height } = page.getSize();
  return { width, height };
}

/** Make sure an asset has a LaTeX-includable sibling (EPS → PDF, SVG/GIF/WebP/TIFF → PNG). */
export async function ensureLatexFile(slug: string, name: string): Promise<string> {
  const src = assetPath(slug, name);
  const target = convertedName(name);
  if (target === name) return name;
  const dst = assetPath(slug, target);
  const fresh = fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs - 1000;
  if (fresh) return target;
  if (ext(name) === '.eps') {
    const r = await run('epstopdf', [`--outfile=${target}`, name], { cwd: path.dirname(src), timeoutMs: 120000 });
    if (r.code !== 0 || !fs.existsSync(dst)) throw new HttpError(500, `EPS conversion failed for ${name}: ${r.stderr || r.stdout}`);
  } else {
    // vector SVG → high resolution PNG; other raster formats → PNG
    const img = ext(name) === '.svg' ? sharp(src, { density: 300 }) : sharp(src);
    await img.png().toFile(dst);
  }
  return target;
}

export async function assetInfo(slug: string, name: string): Promise<AssetInfo> {
  const file = assetPath(slug, name);
  const st = await fsp.stat(file).catch(() => null);
  if (!st) throw new HttpError(404, `Asset not found: ${name}`);
  const cached = metaCache.get(file);
  if (cached && cached.mtime === st.mtimeMs) return cached.info;
  const e = ext(name);
  let info: AssetInfo;
  if (e === '.pdf' || e === '.eps') {
    let dims = { width: 0, height: 0 };
    try {
      const pdf = e === '.pdf' ? file : assetPath(slug, await ensureLatexFile(slug, name));
      dims = await pdfSize(pdf);
    } catch {
      /* keep zero dims */
    }
    info = { name, size: st.size, kind: 'vector', ext: e, ...dims, mtime: st.mtimeMs };
  } else {
    const m = await sharp(file).metadata();
    info = { name, size: st.size, kind: e === '.svg' ? 'vector' : 'raster', ext: e, width: m.width ?? 0, height: m.height ?? 0, mtime: st.mtimeMs };
  }
  metaCache.set(file, { mtime: st.mtimeMs, info });
  return info;
}

export async function listAssets(slug: string): Promise<AssetInfo[]> {
  const dir = path.join(projectDir(slug), 'assets');
  const names = (await fsp.readdir(dir).catch(() => [] as string[])).filter(
    (n) => IMAGE_EXT.includes(ext(n)) && !isHelperFile(n),
  );
  const out: AssetInfo[] = [];
  for (const n of names) {
    try {
      out.push(await assetInfo(slug, n));
    } catch {
      /* skip unreadable */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Store an uploaded file under a safe, unique name. */
export async function saveUpload(slug: string, originalName: string, data: Buffer): Promise<AssetInfo> {
  let name = safeFileName(originalName);
  if (!IMAGE_EXT.includes(ext(name))) throw new HttpError(400, `Unsupported file type: ${ext(name) || originalName}`);
  const dir = path.join(projectDir(slug), 'assets');
  await fsp.mkdir(dir, { recursive: true });
  const stem = name.slice(0, -ext(name).length);
  for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `${stem}-${i}${ext(name)}`;
  await fsp.writeFile(path.join(dir, name), data);
  await ensureLatexFile(slug, name);
  return assetInfo(slug, name);
}

/** Replace an existing asset file in place, invalidating cached previews and converted copies. */
export async function replaceAsset(slug: string, name: string, data: Buffer): Promise<AssetInfo> {
  const file = assetPath(slug, name);
  if (!(await fsp.stat(file).catch(() => null))) throw new HttpError(404, `Asset not found: ${name}`);
  await fsp.writeFile(file, data);
  metaCache.delete(file);
  const helper = convertedName(name);
  if (helper !== name) await fsp.rm(assetPath(slug, helper), { force: true }).catch(() => {});
  await fsp.rm(path.join(projectDir(slug), 'build', 'previews', name + '.webp'), { force: true }).catch(() => {});
  await fsp.rm(path.join(projectDir(slug), 'build', 'draft', 'draft-assets', helper), { force: true }).catch(() => {});
  await ensureLatexFile(slug, name);
  return assetInfo(slug, name);
}

/** Delete an asset along with its converted helper and cached previews. */
export async function deleteAsset(slug: string, name: string): Promise<void> {
  const file = assetPath(slug, name);
  if (!(await fsp.stat(file).catch(() => null))) throw new HttpError(404, `Asset not found: ${name}`);
  await fsp.rm(file, { force: true });
  metaCache.delete(file);
  const helper = convertedName(name);
  if (helper !== name) await fsp.rm(assetPath(slug, helper), { force: true }).catch(() => {});
  await fsp.rm(path.join(projectDir(slug), 'build', 'previews', name + '.webp'), { force: true }).catch(() => {});
  await fsp.rm(path.join(projectDir(slug), 'build', 'draft', 'draft-assets', helper), { force: true }).catch(() => {});
}

const PREVIEW_PX = 1400;

/** Downscaled WebP preview for the editor canvas (cached in build/previews). */
export async function previewFile(slug: string, name: string): Promise<string> {
  const src = assetPath(slug, name);
  const st = await fsp.stat(src).catch(() => null);
  if (!st) throw new HttpError(404, 'Asset not found');
  const dir = path.join(projectDir(slug), 'build', 'previews');
  await fsp.mkdir(dir, { recursive: true });
  const out = path.join(dir, name + '.webp');
  const ost = await fsp.stat(out).catch(() => null);
  if (ost && ost.mtimeMs >= st.mtimeMs) return out;
  const e = ext(name);
  if (e === '.pdf' || e === '.eps') {
    const pdf = e === '.pdf' ? src : assetPath(slug, await ensureLatexFile(slug, name));
    const gs = await ghostscript();
    if (!gs) throw new HttpError(501, 'Ghostscript not available for PDF previews');
    const { width } = await pdfSize(pdf);
    const dpi = Math.max(20, Math.min(600, Math.round((PREVIEW_PX / (width || 500)) * 72)));
    const tmp = path.join(dir, name + '.tmp.png');
    const render = (device: string) =>
      run(gs, ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-dFirstPage=1', '-dLastPage=1', `-sDEVICE=${device}`, `-r${dpi}`, `-sOutputFile=${tmp}`, pdf], {
        timeoutMs: 60000,
      });
    // pngalpha keeps the figure's transparency. Old Ghostscript versions (MiKTeX's mgs 9.25) crash with it on
    // many PDF figures, at any resolution: then render on white with png16m (only the preview loses the transparency).
    let r = await render('pngalpha');
    if (r.code !== 0) {
      await fsp.rm(tmp, { force: true });
      r = await render('png16m');
    }
    if (r.code !== 0) {
      await fsp.rm(tmp, { force: true });
      throw new HttpError(500, 'Preview rendering failed');
    }
    await sharp(tmp).webp({ quality: 85 }).toFile(out);
    await fsp.rm(tmp, { force: true });
  } else {
    await sharp(src, e === '.svg' ? { density: 150 } : {})
      .resize({ width: PREVIEW_PX, height: PREVIEW_PX, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(out);
  }
  return out;
}

const DRAFT_MAX_PX = 1800;

/**
 * Draft compiles use downscaled copies of big raster images: pdflatex spends most of its
 * time embedding multi-megabyte JPEGs, so this makes previews several times faster.
 */
export async function ensureDraftCopy(slug: string, name: string, draftDir: string): Promise<boolean> {
  const e = ext(name);
  if (!['.png', '.jpg', '.jpeg'].includes(e)) return false;
  const src = assetPath(slug, name);
  const st = await fsp.stat(src).catch(() => null);
  if (!st || st.size < 400_000) return false;
  const out = path.join(draftDir, name);
  const ost = await fsp.stat(out).catch(() => null);
  if (ost && ost.mtimeMs >= st.mtimeMs) return true;
  await fsp.mkdir(draftDir, { recursive: true });
  const img = sharp(src).resize({ width: DRAFT_MAX_PX, height: DRAFT_MAX_PX, fit: 'inside', withoutEnlargement: true });
  if (e === '.png') await img.png({ compressionLevel: 6 }).toFile(out);
  else await img.jpeg({ quality: 78 }).toFile(out);
  return true;
}

export { convertedName as latexFileName };
