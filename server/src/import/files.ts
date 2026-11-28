/**
 * Uploaded files for the importer: path validation (zip-slip), .zip expansion and a
 * tiny in-memory file system with LaTeX-like graphics lookup.
 */
import path from 'node:path';
import { unzipSync } from 'fflate';
import { HttpError } from '../paths.js';
import { IMAGE_EXT } from '../assets.js';

export const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_UNZIPPED_BYTES = 2 * 1024 * 1024 * 1024;
const JUNK = /^(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\.git)$/i;
// eslint-disable-next-line no-control-regex
const BAD_NAME = /[<>:"|?*\u0000-\u001f]/;
/** Extensions tried by \includegraphics when none is given (pdflatex order, restricted to common ones). */
export const GRAPHICS_EXT = ['.pdf', '.png', '.jpg', '.jpeg', '.eps'];

/**
 * Normalise an uploaded path to "a/b/c.tex". Throws on absolute paths and ".." segments
 * (zip-slip); returns null for OS junk files that should be ignored.
 */
export function normalizeUploadPath(p: string): string | null {
  const s = p.replace(/\\/g, '/');
  if (s.startsWith('/') || /^[A-Za-z]:/.test(s)) throw new HttpError(400, `Unsafe absolute path in upload: ${p}`);
  const parts = s.split('/').filter((x) => x !== '' && x !== '.');
  if (parts.includes('..')) throw new HttpError(400, `Unsafe path in upload (contains ".."): ${p}`);
  if (!parts.length || parts.some((x) => JUNK.test(x))) return null;
  return parts.join('/');
}

export interface RawUpload {
  path: string;
  data: Buffer;
}

/** Validate and flatten the upload (expanding a single .zip) into path → data. */
export function collectUpload(files: RawUpload[], warnings: string[]): Map<string, Buffer> {
  let entries: RawUpload[] = files;
  if (files.length === 1 && /\.zip$/i.test(files[0].path)) {
    let total = 0;
    let unzipped: Record<string, Uint8Array>;
    try {
      const zip = files[0].data;
      unzipped = unzipSync(new Uint8Array(zip.buffer, zip.byteOffset, zip.byteLength), {
        filter: (f) => {
          if (f.name.endsWith('/')) return false;
          // validate names before anything is extracted
          if (!normalizeUploadPath(f.name)) return false;
          if (f.originalSize > MAX_FILE_BYTES) {
            warnings.push(`Skipped ${f.name}: larger than 100 MB.`);
            return false;
          }
          total += f.originalSize;
          if (total > MAX_UNZIPPED_BYTES) throw new HttpError(400, 'The zip file is too large once unpacked.');
          return true;
        },
      });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, `Could not read the zip file: ${(err as Error).message}`);
    }
    entries = Object.entries(unzipped).map(([p, d]) => ({ path: p, data: Buffer.from(d.buffer, d.byteOffset, d.byteLength) }));
  }

  const out = new Map<string, Buffer>();
  for (const f of entries) {
    const p = normalizeUploadPath(f.path);
    if (!p) continue;
    if (BAD_NAME.test(p)) {
      warnings.push(`Skipped ${p}: the name contains characters that are not allowed in file names.`);
      continue;
    }
    if (f.data.length > MAX_FILE_BYTES) {
      warnings.push(`Skipped ${p}: larger than 100 MB.`);
      continue;
    }
    out.set(p, f.data);
  }
  // Drop a common top-level folder ("my-poster/main.tex" → "main.tex").
  const keys = [...out.keys()];
  const first = keys[0]?.split('/')[0];
  if (first && keys.every((k) => k.includes('/') && k.split('/')[0] === first)) {
    const stripped = new Map<string, Buffer>();
    for (const [k, v] of out) stripped.set(k.slice(first.length + 1), v);
    return stripped;
  }
  return out;
}

/** Decode a text file: UTF-8 if valid, else Latin-1. Line endings are normalised to \n. */
export function decodeText(buf: Buffer): string {
  let s: string;
  try {
    s = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    s = buf.toString('latin1');
  }
  return s.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
}

/** Read-only in-memory file tree with case-insensitive fallback lookup (like TeX on Windows). */
export class Vfs {
  private lower = new Map<string, string>();
  constructor(readonly files: Map<string, Buffer>) {
    for (const k of files.keys()) this.lower.set(k.toLowerCase(), k);
  }
  /** Resolve a relative path (may contain ./ and ../ inside the tree) to a stored key. */
  find(p: string): string | null {
    const n = path.posix.normalize(p.replace(/\\/g, '/')).replace(/^\.\//, '');
    if (n.startsWith('..') || path.posix.isAbsolute(n)) return null;
    if (this.files.has(n)) return n;
    return this.lower.get(n.toLowerCase()) ?? null;
  }
  get(p: string): Buffer | undefined {
    return this.files.get(p);
  }
  text(p: string): string {
    return decodeText(this.files.get(p) ?? Buffer.alloc(0));
  }
  paths(): string[] {
    return [...this.files.keys()];
  }

  /**
   * Find a graphics file the way \includegraphics does: the name as written, then with
   * the default extensions, in each search directory.
   */
  findGraphic(name: string, dirs: string[]): string | null {
    const clean = name.trim().replace(/^"(.*)"$/, '$1').replace(/[{}]/g, '');
    if (!clean) return null;
    for (const dir of dirs) {
      const base = dir ? `${dir.replace(/\/$/, '')}/${clean}` : clean;
      const hit = this.find(base);
      if (hit && IMAGE_EXT.includes(path.extname(hit).toLowerCase())) return hit;
      for (const ext of GRAPHICS_EXT) {
        const h = this.find(base + ext);
        if (h) return h;
      }
    }
    return null;
  }
}

export function dirOf(p: string): string {
  const d = path.posix.dirname(p);
  return d === '.' ? '' : d;
}
