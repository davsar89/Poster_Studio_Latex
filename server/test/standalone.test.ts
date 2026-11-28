import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ps-standalone-'));
process.env.POSTER_PROJECTS_DIR = tmp;
const { createProject, loadPoster, savePoster, snapshot } = await import('../src/projects.js');
const { exportStandaloneZip } = await import('../src/export.js');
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
