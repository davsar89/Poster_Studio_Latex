// Builds desktop/editor/: a copy of the editor's source tree (the server reads its templates and LaTeX resources from it,
// and File › Export full standalone ZIP packs it), the server bundled into one script (sharp stays a package: it is
// native) and the built UI in web/dist. main.js starts editor/server.mjs with Electron's Node.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { build as vite } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const editor = path.resolve(here, '..');
const out = path.join(here, 'editor');
fs.rmSync(out, { recursive: true, force: true });

// Everything but dependencies, build output, tests, posters and this folder.
const skip = new Set(['node_modules', 'dist', '.git', '.trash', 'projects', 'desktop', 'docs', 'test']);
for (const f of fs.readdirSync(editor)) {
  if (skip.has(f)) continue;
  fs.cpSync(path.join(editor, f), path.join(out, f), { recursive: true, filter: (src) => !skip.has(path.basename(src)) });
}

await build({
  entryPoints: [path.join(editor, 'server/src/index.ts')],
  outfile: path.join(out, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['sharp'],
  // CommonJS dependencies (express, multer) call require() for Node's own modules
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});

await vite({ root: path.join(editor, 'web'), logLevel: 'warn', build: { outDir: path.join(out, 'web', 'dist'), emptyOutDir: true } });
console.log('bundled into', out);
