import http from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { HttpError, WEB_DIST, assetPath } from './paths.js';
import {
  createProject,
  deleteProject,
  deleteSnapshot,
  deleteTrashedProject,
  duplicateProject,
  emptyTrash,
  listProjects,
  listSnapshots,
  listTemplates,
  listTrash,
  loadPoster,
  projectMtimes,
  readBib,
  readSnapshot,
  readSnapshotBib,
  restoreTrashedProject,
  saveAsTemplate,
  savePoster,
  snapshot,
  templateThumbPath,
  writeBib,
  bibEntries,
} from './projects.js';
import { deleteAsset, listAssets, previewFile, replaceAsset, saveUpload } from './assets.js';
import { events, getStatus, pdfPath, requestCompile, type CompileMode, type CompileStatus } from './compile/compile.js';
import { setupReport } from './tools.js';
import { exportZip, exportStandaloneZip, exportPdfWithMargins, exportPosterPng, generatedTex } from './export.js';
import { importPoster } from './import/importer.js';

const PORT = Number(process.env.PORT ?? 5174);
const HOST = '127.0.0.1';
const EXIT_WITH_STDIN = process.argv.includes('--exit-with-stdin');

const app = express();
app.disable('x-powered-by');

// Only accept browser requests from this machine (protects the local API from other web pages). The Host check
// stops DNS rebinding: a web page whose own domain is made to point to 127.0.0.1 sends its domain as Host.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const host = req.headers.host;
  if (host && !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host)) {
    res.status(403).json({ error: 'Forbidden host' });
    return;
  }
  next();
});
app.use(express.json({ limit: '20mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024, files: 2000 } });

type Handler = (req: Request, res: Response) => Promise<unknown> | unknown;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};
const slugOf = (req: Request) => String(req.params.slug);
const modeOf = (req: Request): CompileMode => (req.query.mode === 'final' ? 'final' : 'draft');

// ---- setup
app.get('/api/setup', h(async (_req, res) => res.json(await setupReport())));

// ---- projects
app.get('/api/projects', h(async (_req, res) => res.json(await listProjects())));
app.get('/api/templates', h(async (_req, res) => res.json(await listTemplates())));
app.get('/api/templates/:id/thumb', (req, res) => {
  const f = templateThumbPath(String(req.params.id));
  if (!f) return void res.status(404).end();
  res.sendFile(f);
});
app.post(
  '/api/projects/:slug/save-template',
  h(async (req, res) => {
    const { name, description } = req.body ?? {};
    res.json(await saveAsTemplate(slugOf(req), String(name ?? ''), String(description ?? '')));
  }),
);
// ---- trash
app.get('/api/trash', h(async (_req, res) => res.json(await listTrash())));
app.post('/api/trash/:id/restore', h(async (req, res) => res.json({ slug: await restoreTrashedProject(String(req.params.id)) })));
app.delete('/api/trash/:id', h(async (req, res) => {
  await deleteTrashedProject(String(req.params.id));
  res.json({ ok: true });
}));
app.delete('/api/trash', h(async (_req, res) => {
  await emptyTrash();
  res.json({ ok: true });
}));
app.post(
  '/api/projects',
  h(async (req, res) => {
    const { name, template } = req.body ?? {};
    const slug = await createProject(String(name || 'poster'), template ? String(template) : null);
    res.json({ slug });
  }),
);
app.get('/api/projects/:slug', h(async (req, res) => res.json(await loadPoster(slugOf(req)))));
app.get('/api/projects/:slug/meta', h(async (req, res) => res.json(await projectMtimes(slugOf(req)))));
app.put(
  '/api/projects/:slug',
  h(async (req, res) => {
    await savePoster(slugOf(req), req.body);
    res.json({ ok: true, saved: Date.now() });
  }),
);
app.delete(
  '/api/projects/:slug',
  h(async (req, res) => {
    await deleteProject(slugOf(req));
    res.json({ ok: true });
  }),
);
app.post(
  '/api/projects/:slug/duplicate',
  h(async (req, res) => res.json({ slug: await duplicateProject(slugOf(req), String(req.body?.name || slugOf(req) + ' copy')) })),
);
app.get('/api/projects/:slug/thumb', (req, res, next) => {
  try {
    const f = path.join(path.dirname(pdfPath(slugOf(req), 'draft')), 'thumb.png');
    if (!fs.existsSync(f)) return void res.status(404).end();
    res.sendFile(f);
  } catch (e) {
    next(e);
  }
});

// ---- snapshots
app.post('/api/projects/:slug/snapshots', h(async (req, res) => res.json({ name: await snapshot(slugOf(req), String(req.body?.label ?? '')) })));
app.get('/api/projects/:slug/snapshots', h(async (req, res) => res.json(await listSnapshots(slugOf(req)))));
app.get('/api/projects/:slug/snapshots/:name', h(async (req, res) => res.json(await readSnapshot(slugOf(req), String(req.params.name)))));
app.get('/api/projects/:slug/snapshots/:name/bib', h(async (req, res) => res.json({ text: await readSnapshotBib(slugOf(req), String(req.params.name)) })));
app.delete('/api/projects/:slug/snapshots/:name', h(async (req, res) => {
  await deleteSnapshot(slugOf(req), String(req.params.name));
  res.json({ ok: true });
}));

// ---- assets
app.get('/api/projects/:slug/assets', h(async (req, res) => res.json(await listAssets(slugOf(req)))));
app.post(
  '/api/projects/:slug/assets',
  upload.array('files'),
  h(async (req, res) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    const out = [];
    for (const f of files) out.push(await saveUpload(slugOf(req), Buffer.from(f.originalname, 'latin1').toString('utf8'), f.buffer));
    res.json(out);
  }),
);
app.put(
  '/api/projects/:slug/assets/:name',
  upload.single('file'),
  h(async (req, res) => {
    const f = req.file as Express.Multer.File | undefined;
    if (!f) throw new HttpError(400, 'No file uploaded');
    res.json(await replaceAsset(slugOf(req), String(req.params.name), f.buffer));
  }),
);
app.delete(
  '/api/projects/:slug/assets/:name',
  h(async (req, res) => {
    await deleteAsset(slugOf(req), String(req.params.name));
    res.json({ ok: true });
  }),
);
app.get('/api/projects/:slug/assets/:name', (req, res, next) => {
  try {
    res.sendFile(assetPath(slugOf(req), String(req.params.name)));
  } catch (e) {
    next(e);
  }
});
app.get(
  '/api/projects/:slug/preview/:name',
  h(async (req, res) => {
    const f = await previewFile(slugOf(req), String(req.params.name));
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(f);
  }),
);

// ---- bibliography
app.get('/api/projects/:slug/bib', h(async (req, res) => res.json({ text: await readBib(slugOf(req)), entries: await bibEntries(slugOf(req)) })));
app.put(
  '/api/projects/:slug/bib',
  h(async (req, res) => {
    await writeBib(slugOf(req), String(req.body?.text ?? ''));
    res.json({ entries: await bibEntries(slugOf(req)) });
  }),
);

// ---- compile
app.post(
  '/api/projects/:slug/compile',
  h(async (req, res) => {
    const slug = slugOf(req);
    await loadPoster(slug); // 404 if missing
    requestCompile(slug, req.body?.mode === 'final' ? 'final' : 'draft', String(req.body?.revision ?? ''));
    res.json({ ok: true });
  }),
);
app.get('/api/projects/:slug/status', h(async (req, res) => res.json(getStatus(slugOf(req), modeOf(req)))));
app.get('/api/projects/:slug/events', (req, res) => {
  const slug = slugOf(req);
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const send = (s: CompileStatus) => res.write(`data: ${JSON.stringify(s)}\n\n`);
  try {
    send(getStatus(slug, 'draft'));
    send(getStatus(slug, 'final'));
  } catch {
    /* invalid slug */
  }
  const onStatus = (s: string, st: CompileStatus) => {
    if (s === slug) send(st);
  };
  events.on('status', onStatus);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    events.off('status', onStatus);
    clearInterval(ping);
  });
});
app.get('/api/projects/:slug/pdf', (req, res, next) => {
  try {
    const f = pdfPath(slugOf(req), modeOf(req));
    if (!fs.existsSync(f)) return void res.status(404).json({ error: 'No PDF yet. Compile first.' });
    res.setHeader('Cache-Control', 'no-store');
    if (req.query.download) res.attachment(`${slugOf(req)}${modeOf(req) === 'draft' ? '-draft' : ''}.pdf`);
    res.sendFile(f);
  } catch (e) {
    next(e);
  }
});

// ---- export
app.get('/api/projects/:slug/tex', h(async (req, res) => res.type('text/plain').send(await generatedTex(slugOf(req)))));
app.get(
  '/api/projects/:slug/export/standalone',
  h(async (req, res) => {
    const buf = await exportStandaloneZip(slugOf(req));
    res.setHeader('Cache-Control', 'no-store');
    res.attachment(`${slugOf(req)}-standalone.zip`).type('application/zip').send(buf);
  }),
);
app.get(
  '/api/projects/:slug/export/zip',
  h(async (req, res) => {
    const buf = await exportZip(slugOf(req));
    res.attachment(`${slugOf(req)}-latex.zip`).type('application/zip').send(buf);
  }),
);
app.get(
  '/api/projects/:slug/export/pdf-margins',
  h(async (req, res) => {
    const buf = await exportPdfWithMargins(slugOf(req), modeOf(req), Number(req.query.marginCm ?? 1.6));
    res.attachment(`${slugOf(req)}-margins.pdf`).type('application/pdf').send(buf);
  }),
);
app.get(
  '/api/projects/:slug/export/png',
  h(async (req, res) => {
    const dpi = Number(req.query.dpi ?? 150);
    const buf = await exportPosterPng(slugOf(req), modeOf(req), dpi);
    res.setHeader('Cache-Control', 'no-store');
    res.attachment(`${slugOf(req)}.png`).type('image/png').send(buf);
  }),
);

// ---- import
app.post(
  '/api/import',
  upload.array('files'),
  h(async (req, res) => {
    const files = ((req.files as Express.Multer.File[]) ?? []).map((f) => ({
      path: Buffer.from(f.originalname, 'latin1').toString('utf8'),
      data: f.buffer,
    }));
    const paths: string[] = Array.isArray(req.body.paths) ? req.body.paths : req.body.paths ? [req.body.paths] : [];
    paths.forEach((p, i) => files[i] && (files[i].path = p));
    res.json(await importPoster(files, req.body.main ? String(req.body.main) : undefined, String(req.body.name ?? '')));
  }),
);

// ---- static UI (production build)
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
});

const server = http.createServer(app);
server.on('listening', () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
  console.log(`Poster Studio server on http://${HOST}:${actualPort}`);
});
server.on('error', (err: NodeJS.ErrnoException) => {
  // The desktop app asks for the same port at every launch (its settings are stored per origin); when another
  // program holds it, any free port does.
  if (err.code === 'EADDRINUSE' && PORT !== 0 && process.env.POSTER_PORT_FALLBACK) {
    console.log(`Port ${PORT} is in use; taking a free one.`);
    server.listen(0, HOST);
    return;
  }
  throw err;
});
server.listen(PORT, HOST);

if (EXIT_WITH_STDIN) {
  process.stdin.resume();
  process.stdin.on('end', () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
