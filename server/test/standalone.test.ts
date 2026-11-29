import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ps-standalone-'));
process.env.POSTER_PROJECTS_DIR = tmp;
const { createProject, loadPoster, savePoster, snapshot } = await import('../src/projects.js');
const { exportStandaloneZip } = await import('../src/export.js');
const { importPoster } = await import('../src/import/importer.js');
const { SCHEMA_VERSION } = await import('@ps/shared');
afterAll(() => fs.rm(tmp, { recursive: true, force: true }));

it('preserves the editable project, unused assets, source and versions in a portable editor', async () => {
  const slug = await createProject('Portable poster', null);
  const other = await createProject('Unrelated poster', null);
  const poster = await loadPoster(slug);
  poster.meta.title = 'A portable poster with $E = mc^2$';
  poster.theme.titleSizePt = 91;
  poster.latex.macros = '\\newcommand{\\sample}{Preserved}';
  await savePoster(slug, poster);
  const version = await snapshot(slug, 'Before travelling');
  const dir = path.join(tmp, slug);
  await fs.writeFile(path.join(dir, 'assets', 'unused.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>');
  await fs.writeFile(path.join(dir, 'refs.bib'), '@article{sample,title={A reference},year={2026}}');
  await fs.writeFile(path.join(dir, 'custom.bst'), '% custom bibliography style');
  await fs.mkdir(path.join(dir, 'source', 'nested'), { recursive: true });
  await fs.writeFile(path.join(dir, 'source', 'nested', 'original.tex'), '\\sample');
  await fs.mkdir(path.join(dir, 'build'));
  await fs.writeFile(path.join(dir, 'build', 'poster.log'), 'regenerated');

  const files = unzipSync(await exportStandaloneZip(slug));
  const root = `poster-studio/projects/${slug}`;
  const text = (name: string) => strFromU8(files[name]);
  expect(JSON.parse(text(`${root}/poster.json`))).toEqual(poster);
  expect(JSON.parse(text(`${root}/history/${version}`)).meta.title).toBe(poster.meta.title);
  expect(text(`${root}/assets/unused.svg`)).toContain('<circle r="10"/>');
  expect(text(`${root}/refs.bib`)).toContain('A reference');
  expect(text(`${root}/custom.bst`)).toContain('custom bibliography style');
  expect(text(`${root}/source/nested/original.tex`)).toBe('\\sample');
  expect(Object.keys(files).some((name) => name.startsWith(`poster-studio/projects/${other}/`))).toBe(false);
  expect(Object.keys(files).some((name) => name.includes('/node_modules/') || name.startsWith(`${root}/build/`))).toBe(false);
  expect(JSON.parse(text('poster-studio/package.json')).workspaces).toEqual(expect.arrayContaining(['shared', 'server', 'web']));
  expect(files['poster-studio/package-lock.json']).toBeDefined();
  expect(files['poster-studio/server/src/index.ts']).toBeDefined();
  expect(files['poster-studio/web/src/main.tsx']).toBeDefined();
  expect(text('poster-studio/START-HERE.txt')).toContain('sh start-editor.sh');
  expect(text('poster-studio/start-editor.bat')).toContain('npm ci');
  expect(text('poster-studio/start-editor.sh')).toContain('npm ci');
}, 30_000); // zips the whole editor source

it('opens its own standalone ZIP again as the same poster, untrusted, ignoring the bundled templates', async () => {
  const slug = await createProject('Round trip', null);
  const poster = await loadPoster(slug);
  poster.meta.title = 'Travelling poster';
  poster.latex.macros = '\\newcommand{\\sample}{Preserved}';
  await savePoster(slug, poster);
  const version = await snapshot(slug, 'Before travelling');
  const dir = path.join(tmp, slug);
  await fs.writeFile(path.join(dir, 'assets', 'figure.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="5" height="5"/></svg>');
  await fs.writeFile(path.join(dir, 'refs.bib'), '@book{trip,title={Round trip},year={2026}}');
  await fs.mkdir(path.join(dir, 'build'), { recursive: true });
  await fs.writeFile(path.join(dir, 'build', 'poster.log'), 'regenerated');

  const report = await importPoster([{ path: `${slug}-standalone.zip`, data: await exportStandaloneZip(slug) }], undefined, 'Round trip copy');
  expect(report.kind).toBe('project');
  expect(report.warnings.join(' ')).toContain('Advanced tab');
  const copy = path.join(tmp, report.slug);
  expect(await loadPoster(report.slug)).toEqual({ ...poster, latex: { ...poster.latex, trusted: false } });
  expect(await fs.readFile(path.join(copy, 'refs.bib'), 'utf8')).toContain('Round trip');
  expect(await fs.readFile(path.join(copy, 'assets', 'figure.svg'), 'utf8')).toContain('<rect');
  expect(JSON.parse(await fs.readFile(path.join(copy, 'history', version), 'utf8')).latex.trusted).toBe(false);
  await expect(fs.access(path.join(copy, 'build'))).rejects.toThrow();
}, 30_000);

it('opens a copied project folder, and refuses a poster from a newer Poster Studio', async () => {
  const slug = await createProject('Folder copy', null);
  const dir = path.join(tmp, slug);
  const upload = async (rel: string) => ({ path: `${slug}/${rel}`, data: await fs.readFile(path.join(dir, ...rel.split('/'))) });
  const report = await importPoster([await upload('poster.json'), await upload('refs.bib')], undefined, '');
  expect(report.kind).toBe('project');
  expect((await loadPoster(report.slug)).meta.title).toBe((await loadPoster(slug)).meta.title);

  const newer = { ...(await loadPoster(slug)), schemaVersion: SCHEMA_VERSION + 1 };
  await expect(importPoster([{ path: 'poster.json', data: Buffer.from(JSON.stringify(newer)) }], undefined, '')).rejects.toThrow('newer version');
});

it('rejects missing projects instead of exporting an empty project', async () => {
  await expect(exportStandaloneZip('missing-poster')).rejects.toThrow('Project not found');
});

it.skipIf(process.platform === 'win32')('reports linked project files rather than silently omitting them', async () => {
  const slug = await createProject('Linked asset', null);
  await fs.writeFile(path.join(tmp, 'outside.txt'), 'not a project asset');
  await fs.symlink(path.join(tmp, 'outside.txt'), path.join(tmp, slug, 'assets', 'linked.txt'));
  await expect(exportStandaloneZip(slug)).rejects.toThrow('copy linked files into the project');
});
