import type { BibEntry, Poster } from '@ps/shared';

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
export interface ProjectMtimes {
  posterMtime: number;
  bibMtime: number;
  assetsMtime: number;
}
export interface TemplateSummary {
  id: string;
  name: string;
  description: string;
  custom?: boolean;
}
export interface AssetInfo {
  name: string;
  size: number;
  kind: 'raster' | 'vector';
  ext: string;
  width: number;
  height: number;
  mtime: number;
}
export interface Diagnostic {
  severity: 'error' | 'warning';
  message: string;
  detail: string;
  line?: number;
  targetId?: string;
  targetKind?: string;
}
export interface ColumnMeasure {
  column: number;
  naturalPt: number;
  availablePt: number;
}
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
  pdfRevision?: string;
  pdfUpdated?: number;
}
export interface ToolInfo {
  name: string;
  found: boolean;
  version?: string;
  hint?: string;
}
export interface ImportReport {
  slug: string;
  /** 'project': a Poster Studio project opened as it was; 'latex': a .tex poster converted. */
  kind: 'project' | 'latex';
  converted: number;
  raw: { id: string; label: string }[];
  warnings: string[];
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }
  const r = await fetch(url, init);
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try {
      msg = (await r.json()).error ?? msg;
    } catch {
      /* not json */
    }
    throw new Error(msg);
  }
  const ct = r.headers.get('content-type') ?? '';
  if (ct.includes('application/zip')) return r.blob() as Promise<T>;
  return (ct.includes('json') ? r.json() : r.text()) as Promise<T>;
}

const p = (slug: string) => `/api/projects/${encodeURIComponent(slug)}`;

export const api = {
  setup: () => req<ToolInfo[]>('GET', '/api/setup'),
  projects: () => req<ProjectSummary[]>('GET', '/api/projects'),
  templates: () => req<TemplateSummary[]>('GET', '/api/templates'),
  createProject: (name: string, template: string | null) => req<{ slug: string }>('POST', '/api/projects', { name, template }),
  deleteProject: (slug: string) => req('DELETE', p(slug)),
  duplicateProject: (slug: string, name: string) => req<{ slug: string }>('POST', `${p(slug)}/duplicate`, { name }),
  saveTemplate: (slug: string, name: string, description: string) => req<TemplateSummary>('POST', `${p(slug)}/save-template`, { name, description }),
  trash: () => req<TrashedProject[]>('GET', '/api/trash'),
  restoreTrash: (id: string) => req<{ slug: string }>('POST', `/api/trash/${encodeURIComponent(id)}/restore`),
  deleteTrash: (id: string) => req('DELETE', `/api/trash/${encodeURIComponent(id)}`),
  emptyTrash: () => req('DELETE', '/api/trash'),
  load: (slug: string) => req<Poster>('GET', p(slug)),
  meta: (slug: string) => req<ProjectMtimes>('GET', `${p(slug)}/meta`),
  save: (slug: string, poster: Poster) => req<{ ok: boolean; saved?: number }>('PUT', p(slug), poster),
  standaloneZip: (slug: string) => req<Blob>('GET', `${p(slug)}/export/standalone`),
  snapshot: (slug: string, label: string) => req<{ name: string }>('POST', `${p(slug)}/snapshots`, { label }),
  snapshots: (slug: string) => req<string[]>('GET', `${p(slug)}/snapshots`),
  readSnapshot: (slug: string, name: string) => req<Poster>('GET', `${p(slug)}/snapshots/${encodeURIComponent(name)}`),
  readSnapshotBib: (slug: string, name: string) => req<{ text: string | null }>('GET', `${p(slug)}/snapshots/${encodeURIComponent(name)}/bib`),
  deleteSnapshot: (slug: string, name: string) => req('DELETE', `${p(slug)}/snapshots/${encodeURIComponent(name)}`),
  assets: (slug: string) => req<AssetInfo[]>('GET', `${p(slug)}/assets`),
  upload: (slug: string, files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f, f.name));
    return req<AssetInfo[]>('POST', `${p(slug)}/assets`, fd);
  },
  replaceAsset: (slug: string, name: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file, file.name);
    return req<AssetInfo>('PUT', `${p(slug)}/assets/${encodeURIComponent(name)}`, fd);
  },
  deleteAsset: (slug: string, name: string) => req('DELETE', `${p(slug)}/assets/${encodeURIComponent(name)}`),
  bib: (slug: string) => req<{ text: string; entries: BibEntry[] }>('GET', `${p(slug)}/bib`),
  saveBib: (slug: string, text: string) => req<{ entries: BibEntry[] }>('PUT', `${p(slug)}/bib`, { text }),
  compile: (slug: string, mode: CompileMode, revision: string) => req('POST', `${p(slug)}/compile`, { mode, revision }),
  tex: (slug: string) => req<string>('GET', `${p(slug)}/tex`),
  importPoster: (files: File[], paths: string[], name: string, main?: string) => {
    const fd = new FormData();
    files.forEach((f, i) => {
      fd.append('files', f, f.name);
      fd.append('paths', paths[i]);
    });
    fd.append('name', name);
    if (main) fd.append('main', main);
    return req<ImportReport>('POST', '/api/import', fd);
  },
};

export const urls = {
  asset: (slug: string, name: string) => `${p(slug)}/assets/${encodeURIComponent(name)}`,
  preview: (slug: string, name: string, v?: number) => `${p(slug)}/preview/${encodeURIComponent(name)}${v ? `?v=${v}` : ''}`,
  pdf: (slug: string, mode: CompileMode, v?: number, download = false) =>
    `${p(slug)}/pdf?mode=${mode}${v ? `&v=${v}` : ''}${download ? '&download=1' : ''}`,
  thumb: (slug: string, v?: number) => `${p(slug)}/thumb${v ? `?v=${v}` : ''}`,
  events: (slug: string) => `${p(slug)}/events`,
  zip: (slug: string) => `${p(slug)}/export/zip`,
  pdfMargins: (slug: string, mode: CompileMode, marginCm: number) => `${p(slug)}/export/pdf-margins?mode=${mode}&marginCm=${marginCm}`,
  png: (slug: string, mode: CompileMode, dpi = 150) => `${p(slug)}/export/png?mode=${mode}&dpi=${dpi}`,
};
