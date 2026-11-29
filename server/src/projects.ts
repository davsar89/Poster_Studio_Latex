import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { blankPoster, captionDoc, contactGapOnBar, defaultLogos, posterSchema, parseBib, SCHEMA_VERSION, walkElements, walkRich, type Poster } from '@ps/shared';
import { HttpError, PROJECTS_DIR, TEMPLATES_DIR, USER_TEMPLATES_DIR, RESOURCES_DIR, TRASH_DIR, templateDirs, projectDir, slugify } from './paths.js';

export interface ProjectSummary {
  slug: string;
  title: string;
  updated: number;
  hasThumb: boolean;
}

export interface TrashedProject {
  id: string;
  slug: string;
  title: string;
  deletedAt: number;
}

export interface TemplateSummary {
  id: string;
  name: string;
  description: string;
  custom?: boolean;
}

async function exists(p: string) {
  return !!(await fsp.stat(p).catch(() => null));
}

/** Write atomically: temp file then rename, so a crash never leaves a half-written poster. */
export async function writeAtomic(file: string, data: string | Buffer) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, data);
  await fsp.rename(tmp, file);
}

export async function listProjects(): Promise<ProjectSummary[]> {
  await fsp.mkdir(PROJECTS_DIR, { recursive: true });
  const out: ProjectSummary[] = [];
  for (const slug of await fsp.readdir(PROJECTS_DIR)) {
    const file = path.join(PROJECTS_DIR, slug, 'poster.json');
    const st = await fsp.stat(file).catch(() => null);
    if (!st) continue;
    let title = slug;
    try {
      title = JSON.parse(await fsp.readFile(file, 'utf8')).meta?.title?.split('\n').join(' ') || slug;
    } catch {
      /* corrupted: still list it */
    }
    out.push({ slug, title, updated: st.mtimeMs, hasThumb: await exists(path.join(PROJECTS_DIR, slug, 'build', 'thumb.png')) });
  }
  return out.sort((a, b) => b.updated - a.updated);
}

/** The template new posters start from: Blank posters take its look, imported posters its theme. */
export const DEFAULT_TEMPLATE = 'a0-landscape';

export async function loadTemplate(id: string): Promise<{ dir: string; poster: Poster }> {
  if (!/^[a-z0-9-]+$/.test(id)) throw new HttpError(400, 'Invalid template');
  for (const root of templateDirs()) {
    const dir = path.join(root, id);
    const file = path.join(dir, 'poster.json');
    if (await exists(file)) return { dir, poster: migrate(JSON.parse(await fsp.readFile(file, 'utf8'))) };
  }
  throw new HttpError(404, 'Template not found');
}

export function templateThumbPath(id: string): string | null {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  for (const root of templateDirs()) {
    const f = path.join(root, id, 'thumb.png');
    if (fs.existsSync(f)) return f;
  }
  return null;
}

/** Templates, the default first. */
export async function listTemplates(): Promise<TemplateSummary[]> {
  const seen = new Set<string>();
  const out: TemplateSummary[] = [];
  for (const root of templateDirs()) {
    const custom = root === USER_TEMPLATES_DIR && USER_TEMPLATES_DIR !== TEMPLATES_DIR;
    for (const id of await fsp.readdir(root).catch(() => [] as string[])) {
      if (seen.has(id)) continue;
      const f = path.join(root, id, 'template.json');
      if (!(await exists(f))) continue;
      seen.add(id);
      const t = JSON.parse(await fsp.readFile(f, 'utf8'));
      out.push({ id, name: t.name ?? id, description: t.description ?? '', custom: custom || !!t.custom });
    }
  }
  return out.sort((a, b) => Number(b.id === DEFAULT_TEMPLATE) - Number(a.id === DEFAULT_TEMPLATE) || a.id.localeCompare(b.id));
}

/** Save an existing project as a reusable template. */
export async function saveAsTemplate(slug: string, name: string, description: string): Promise<TemplateSummary> {
  const src = projectDir(slug);
  await loadPoster(slug); // 404 if missing
  const cleanName = name.trim() || slug;
  const base = slugify(cleanName);
  await fsp.mkdir(USER_TEMPLATES_DIR, { recursive: true });
  let id = base;
  // unique among all templates: a user template with a built-in's id would hide it
  const taken = async (x: string) => (await Promise.all(templateDirs().map((r) => exists(path.join(r, x))))).some(Boolean);
  for (let i = 2; await taken(id); i++) id = `${base}-${i}`;
  const dst = path.join(USER_TEMPLATES_DIR, id);
  await fsp.mkdir(dst, { recursive: true });
  try {
    await fsp.copyFile(path.join(src, 'poster.json'), path.join(dst, 'poster.json'));
    const bib = path.join(src, 'refs.bib');
    if (await exists(bib)) await fsp.copyFile(bib, path.join(dst, 'refs.bib'));
    for (const f of await fsp.readdir(src)) {
      if (f.endsWith('.bst')) await fsp.copyFile(path.join(src, f), path.join(dst, f));
    }
    const assetsDir = path.join(src, 'assets');
    if (await exists(assetsDir)) await fsp.cp(assetsDir, path.join(dst, 'assets'), { recursive: true });
    else await fsp.mkdir(path.join(dst, 'assets'), { recursive: true });
    const thumb = path.join(src, 'build', 'thumb.png');
    if (await exists(thumb)) await fsp.copyFile(thumb, path.join(dst, 'thumb.png'));
    const meta = { name: cleanName, description: description.trim(), custom: true };
    await writeAtomic(path.join(dst, 'template.json'), JSON.stringify(meta, null, 2));
    return { id, ...meta };
  } catch (err) {
    await fsp.rm(dst, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

async function uniqueSlug(name: string) {
  const base = slugify(name);
  let slug = base;
  for (let i = 2; await exists(path.join(PROJECTS_DIR, slug)); i++) slug = `${base}-${i}`;
  return slug;
}

export async function createProject(name: string, template: string | null): Promise<string> {
  const slug = await uniqueSlug(name);
  const dir = path.join(PROJECTS_DIR, slug);
  if (template) {
    const tdir = (await loadTemplate(template)).dir;
    const skip = new Set(['template.json', 'thumb.png'].map((f) => path.join(tdir, f)));
    await fsp.cp(tdir, dir, { recursive: true, filter: (src) => !skip.has(src) });
  } else {
    // Blank: empty sections with the default template's look (theme, column widths, header artwork).
    const tpl = await loadTemplate(DEFAULT_TEMPLATE);
    const poster = blankPoster();
    poster.theme = structuredClone(tpl.poster.theme);
    // header artwork with a bar behind the contact line: keep the line on the bar for this title
    if (poster.theme.background.type === 'image')
      poster.theme.spacing.contactGapCm = contactGapOnBar(tpl.poster.theme, tpl.poster.meta.title, poster.theme, poster.meta.title);
    poster.columns.forEach((c, i) => (c.width = tpl.poster.columns[i]?.width ?? c.width));
    await fsp.mkdir(path.join(dir, 'assets'), { recursive: true });
    const bg = poster.theme.background;
    if (bg.type === 'image' && bg.asset) await fsp.copyFile(path.join(tpl.dir, 'assets', bg.asset), path.join(dir, 'assets', bg.asset));
    await fsp.writeFile(path.join(dir, 'poster.json'), JSON.stringify(poster, null, 1));
    await fsp.writeFile(path.join(dir, 'refs.bib'), '% Add your BibTeX entries here\n');
  }
  await fsp.mkdir(path.join(dir, 'assets'), { recursive: true });
  await makeWritable(dir);
  return slug;
}

/** Copies keep the source's file modes: those of an installed, read-only template would make the poster read-only. */
async function makeWritable(p: string): Promise<void> {
  const st = await fsp.stat(p);
  await fsp.chmod(p, st.mode | (st.isDirectory() ? 0o700 : 0o600));
  if (st.isDirectory()) for (const f of await fsp.readdir(p)) await makeWritable(path.join(p, f));
}

export async function newProjectDir(name: string): Promise<{ slug: string; dir: string }> {
  const slug = await uniqueSlug(name);
  const dir = path.join(PROJECTS_DIR, slug);
  await fsp.mkdir(path.join(dir, 'assets'), { recursive: true });
  return { slug, dir };
}

export function migrate(p: any): Poster {
  if (!p.schemaVersion) p.schemaVersion = SCHEMA_VERSION;
  // Before schema 2 captions were plain strings (with $math$); found by type, since unversioned files
  // were stamped with the current version above.
  walkElements(p as Poster, (el: any) => {
    if (el.type === 'image' && typeof el.caption === 'string') el.caption = el.caption.trim() ? captionDoc(el.caption) : undefined;
    // Images from before the "Flexible size" switch (or written by hand) have no flag; the save validation requires
    // one, so without it every save of the poster failed. Missing has always meant "not flexible" for Auto-fit.
    if (el.type === 'image' && typeof el.flexible !== 'boolean') el.flexible = false;
    if (el.type === 'text')
      walkRich(el.doc, (n) => {
        if (n.type === 'figure' && typeof n.attrs?.caption === 'string') n.attrs.caption = n.attrs.caption.trim() ? captionDoc(n.attrs.caption) : null;
      });
  });
  p.schemaVersion = Math.max(p.schemaVersion, SCHEMA_VERSION);
  const sp = p.theme?.spacing;
  // Posters saved before the gap was a setting used a fixed 1.3 cm.
  if (sp && sp.contactGapCm === undefined) sp.contactGapCm = 1.3;
  // Before shared/src/header.ts the header gaps were 1 ex above the title and 1.5 ex below it
  // (Helvetica's ex is 0.523 of the normal font size, 24.88 pt times the scale).
  if (sp && sp.headerTopCm === undefined) {
    const exCm = (0.523 * 24.88 * p.theme.size.scale * 2.54) / 72.27;
    sp.headerTopCm = Math.round(exCm * 100) / 100;
    sp.titleGapCm = Math.round(1.5 * exCm * 100) / 100;
  }
  if (p.theme && p.theme.figureNumbers === undefined) p.theme.figureNumbers = false;
  if (p.meta && !p.meta.logos) p.meta.logos = defaultLogos();
  return p as Poster;
}

export async function loadPoster(slug: string): Promise<Poster> {
  const file = path.join(projectDir(slug), 'poster.json');
  if (!(await exists(file))) throw new HttpError(404, 'Project not found');
  return migrate(JSON.parse(await fsp.readFile(file, 'utf8')));
}

export async function savePoster(slug: string, data: unknown): Promise<void> {
  const res = posterSchema.safeParse(data);
  if (!res.success) throw new HttpError(400, 'Invalid poster data: ' + res.error.message.slice(0, 500));
  const dir = projectDir(slug);
  if (!(await exists(dir))) throw new HttpError(404, 'Project not found');
  await writeAtomic(path.join(dir, 'poster.json'), JSON.stringify(res.data, null, 1));
}

export async function snapshot(slug: string, label: string): Promise<string> {
  const dir = projectDir(slug);
  const hist = path.join(dir, 'history');
  await fsp.mkdir(hist, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safe = label.replace(/[^\w -]/g, '').trim().slice(0, 40).replace(/\s+/g, '-');
  const name = `${stamp}${safe ? '_' + safe : ''}.json`;
  await fsp.copyFile(path.join(dir, 'poster.json'), path.join(hist, name));
  const bib = path.join(dir, 'refs.bib');
  if (await exists(bib)) await fsp.copyFile(bib, path.join(hist, name.replace(/\.json$/, '.bib'))).catch(() => {});
  return name;
}

export async function listSnapshots(slug: string) {
  const hist = path.join(projectDir(slug), 'history');
  const names = (await fsp.readdir(hist).catch(() => [] as string[])).filter((n) => n.endsWith('.json'));
  return names.sort().reverse();
}

export async function readSnapshot(slug: string, name: string): Promise<Poster> {
  if (!/^[\w.-]+\.json$/.test(name)) throw new HttpError(400, 'Invalid snapshot');
  return migrate(JSON.parse(await fsp.readFile(path.join(projectDir(slug), 'history', name), 'utf8')));
}

export async function readSnapshotBib(slug: string, name: string): Promise<string | null> {
  if (!/^[\w.-]+\.json$/.test(name)) throw new HttpError(400, 'Invalid snapshot');
  const file = path.join(projectDir(slug), 'history', name.replace(/\.json$/, '.bib'));
  return fsp.readFile(file, 'utf8').catch(() => null);
}

export async function deleteSnapshot(slug: string, name: string): Promise<void> {
  if (!/^[\w.-]+\.json$/.test(name)) throw new HttpError(400, 'Invalid snapshot');
  const hist = path.join(projectDir(slug), 'history');
  await fsp.rm(path.join(hist, name), { force: true });
  await fsp.rm(path.join(hist, name.replace(/\.json$/, '.bib')), { force: true });
}

export async function projectMtimes(slug: string): Promise<{ posterMtime: number; bibMtime: number; assetsMtime: number }> {
  const dir = projectDir(slug);
  const posterSt = await fsp.stat(path.join(dir, 'poster.json')).catch(() => null);
  if (!posterSt) throw new HttpError(404, 'Project not found');
  const bibSt = await fsp.stat(path.join(dir, 'refs.bib')).catch(() => null);
  let assetsMtime = 0;
  const assetsDir = path.join(dir, 'assets');
  for (const f of await fsp.readdir(assetsDir).catch(() => [] as string[])) {
    const st = await fsp.stat(path.join(assetsDir, f)).catch(() => null);
    if (st && st.mtimeMs > assetsMtime) assetsMtime = st.mtimeMs;
  }
  return { posterMtime: posterSt.mtimeMs, bibMtime: bibSt?.mtimeMs ?? 0, assetsMtime };
}

export async function deleteProject(slug: string) {
  const dir = projectDir(slug);
  // Move to a trash folder instead of deleting outright.
  await fsp.mkdir(TRASH_DIR, { recursive: true });
  await fsp.rename(dir, path.join(TRASH_DIR, `${slug}-${Date.now()}`));
}

const TRASH_ID_RE = /^[a-z0-9][a-z0-9-]{0,80}-\d{10,16}$/;

export async function listTrash(): Promise<TrashedProject[]> {
  const names = await fsp.readdir(TRASH_DIR).catch(() => [] as string[]);
  const out: TrashedProject[] = [];
  for (const id of names) {
    if (!TRASH_ID_RE.test(id)) continue;
    const file = path.join(TRASH_DIR, id, 'poster.json');
    if (!(await exists(file))) continue;
    const m = /^(.+)-(\d+)$/.exec(id);
    const slug = m ? m[1] : id;
    const deletedAt = m ? Number(m[2]) : 0;
    let title = slug;
    try {
      title = JSON.parse(await fsp.readFile(file, 'utf8')).meta?.title?.split('\n').join(' ') || slug;
    } catch {
      /* corrupted */
    }
    out.push({ id, slug, title, deletedAt });
  }
  return out.sort((a, b) => b.deletedAt - a.deletedAt);
}

export async function restoreTrashedProject(id: string): Promise<string> {
  if (!TRASH_ID_RE.test(id)) throw new HttpError(400, 'Invalid trash item');
  const src = path.join(TRASH_DIR, id);
  if (!(await exists(src))) throw new HttpError(404, 'Trash item not found');
  const baseSlug = id.replace(/-\d+$/, '');
  const slug = await uniqueSlug(baseSlug);
  await fsp.mkdir(PROJECTS_DIR, { recursive: true });
  await fsp.rename(src, path.join(PROJECTS_DIR, slug));
  return slug;
}

export async function deleteTrashedProject(id: string): Promise<void> {
  if (!TRASH_ID_RE.test(id)) throw new HttpError(400, 'Invalid trash item');
  await fsp.rm(path.join(TRASH_DIR, id), { recursive: true, force: true });
}

export async function emptyTrash(): Promise<void> {
  for (const item of await listTrash()) {
    await fsp.rm(path.join(TRASH_DIR, item.id), { recursive: true, force: true });
  }
}

export async function duplicateProject(slug: string, name: string) {
  const src = projectDir(slug);
  const dst = await uniqueSlug(name);
  await fsp.cp(src, path.join(PROJECTS_DIR, dst), { recursive: true, filter: (s) => !s.includes(`${path.sep}build`) });
  return dst;
}

// ---- bibliography
export function bibPath(slug: string) {
  return path.join(projectDir(slug), 'refs.bib');
}

export async function readBib(slug: string): Promise<string> {
  return fsp.readFile(bibPath(slug), 'utf8').catch(() => '');
}

export async function writeBib(slug: string, text: string) {
  await writeAtomic(bibPath(slug), text);
}

export async function bibEntries(slug: string) {
  return parseBib(await readBib(slug));
}

/** The .bst used for the bibliography: project copy, else bundled resource, else a standard style. */
export function findBst(slug: string, style: string): string | null {
  for (const dir of [projectDir(slug), RESOURCES_DIR]) {
    const f = path.join(dir, `${style}.bst`);
    if (fs.existsSync(f)) return f;
  }
  return null;
}
