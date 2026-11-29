/**
 * Opening a Poster Studio project from a ZIP or a folder: the standalone ZIP of File › Export (the project is in
 * poster-studio/projects/<slug>/, next to the editor and its templates), or a copied project folder (poster.json at
 * its root). The project is copied as it is (images, refs.bib, named versions, original LaTeX sources), without its
 * build/ folder, which is regenerated.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { elementRich, posterSchema, SCHEMA_VERSION, walkElements, walkRich, type Poster } from '@ps/shared';
import { migrate, newProjectDir, writeAtomic } from '../projects.js';
import { HttpError } from '../paths.js';
import { decodeText, type Vfs } from './files.js';

/** Where the project is in the upload ('' for the root, else "…/projects/<slug>/"), or null if it is not one. */
export function findNativeProject(vfs: Vfs, warnings: string[]): string | null {
  const paths = vfs.paths();
  if (paths.includes('poster.json')) return '';
  // Only a projects/<slug>/ folder: the standalone ZIP also holds the editor's templates/*/poster.json.
  const found = paths
    .map((p) => /^((?:.*\/)?projects\/[^/]+\/)poster\.json$/.exec(p)?.[1])
    .filter((p): p is string => !!p)
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  if (found.length > 1) warnings.push(`The upload holds ${found.length} posters; opened the one in ${found[0].replace(/\/$/, '')}.`);
  return found[0] ?? null;
}

/** Custom LaTeX that only compiles once the poster is trusted. */
function hasCustomLatex(p: Poster): boolean {
  let found = !!(p.latex.macros.trim() || p.latex.extraPreamble.trim());
  walkElements(p, (el) => {
    if (el.type === 'raw') found = true;
    walkRich(elementRich(el), (n) => {
      if (n.attrs?.latex) found = true;
    });
    if (found) return false;
  });
  return found;
}

/** Validate a poster.json from an upload: newer formats are refused, older ones are brought up to date. */
function readPoster(text: string, file: string): Poster {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(400, `${file} is not valid JSON.`);
  }
  if (typeof raw?.schemaVersion === 'number' && raw.schemaVersion > SCHEMA_VERSION)
    throw new HttpError(400, 'This poster was made with a newer version of Poster Studio. Update Poster Studio to open it.');
  const check = posterSchema.safeParse(migrate(raw));
  if (!check.success) throw new HttpError(400, `${file} is not a valid Poster Studio poster: ${check.error.message.slice(0, 400)}`);
  return check.data;
}

export async function importNativeProject(vfs: Vfs, prefix: string, name: string | undefined, warnings: string[]): Promise<string> {
  const poster = readPoster(vfs.text(prefix + 'poster.json'), 'poster.json');
  // A poster from elsewhere: its custom LaTeX waits for the user's permission, as with an imported .tex.
  if (poster.latex.trusted && hasCustomLatex(poster))
    warnings.push('Its custom LaTeX (macros, preamble, raw parts) only compiles after you allow it in the Advanced tab.');
  poster.latex.trusted = false;

  const { slug, dir } = await newProjectDir(name?.trim() || poster.meta.title.split('\n')[0] || 'poster');
  try {
    for (const p of vfs.paths()) {
      if (!p.startsWith(prefix)) continue;
      const rel = p.slice(prefix.length);
      if (rel === 'poster.json' || rel === 'build' || rel.startsWith('build/')) continue;
      const dst = path.resolve(dir, ...rel.split('/'));
      if (!dst.startsWith(dir + path.sep)) throw new HttpError(400, `Unsafe path in upload: ${p}`);
      let data = vfs.get(p)!;
      // Named versions are posters too: restoring one must not bring the trust back.
      if (/^history\/[^/]+\.json$/.test(rel)) {
        try {
          const v = JSON.parse(decodeText(data));
          if (v?.latex) v.latex.trusted = false;
          data = Buffer.from(JSON.stringify(v, null, 1));
        } catch {
          warnings.push(`Skipped the unreadable version ${rel}.`);
          continue;
        }
      }
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      await fsp.writeFile(dst, data);
    }
    await fsp.access(path.join(dir, 'refs.bib')).catch(() => fsp.writeFile(path.join(dir, 'refs.bib'), '% Add your BibTeX entries here\n'));
    await writeAtomic(path.join(dir, 'poster.json'), JSON.stringify(poster, null, 1));
  } catch (err) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
  return slug;
}
