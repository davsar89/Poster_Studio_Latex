import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Copy, FileUp, LayoutTemplate, MoreHorizontal, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { api, urls, type ImportReport, type ProjectSummary, type TemplateSummary, type TrashedProject } from '../api';
import { navigate } from '../lib/nav';
import { Button, Modal, cx, inputCls } from './ui/primitives';
import { useDialogs } from '../store/dialogs';
import { UiScaleControl } from './UiScaleControl';

export function Home() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [trash, setTrash] = useState<TrashedProject[]>([]);
  const reload = () => {
    void api.projects().then(setProjects).catch((e) => toast.error(e.message));
    void api.trash().then(setTrash).catch(() => undefined);
  };
  useEffect(() => {
    reload();
  }, []);

  return (
    <div className="h-full overflow-auto bg-neutral-50">
      <div className="mx-auto max-w-6xl px-8 py-10">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2">
              <img src="/favicon.svg" alt="" className="size-7" />
              <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Poster Studio</h1>
            </div>
            <p className="text-sm text-neutral-600">Design scientific posters visually. LaTeX does the typesetting.</p>
          </div>
          <div className="flex items-center gap-2">
            <UiScaleControl className="mr-3" />
            {trash.length > 0 && (
              <Button variant="ghost" onClick={() => useDialogs.getState().set({ trashOpen: true })}>
                <Trash2 className="size-4" /> Trash ({trash.length})
              </Button>
            )}
            <Button variant="secondary" onClick={() => useDialogs.getState().set({ importOpen: true })}>
              <FileUp className="size-4" /> Import poster
            </Button>
            <Button variant="primary" onClick={() => useDialogs.getState().set({ newPoster: true })}>
              <Plus className="size-4" /> New poster
            </Button>
          </div>
        </div>

        <h2 className="mb-3 text-xs font-semibold tracking-wide text-neutral-500 uppercase">Your posters</h2>
        {projects === null ? (
          <div className="text-sm text-neutral-500">Loading…</div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-10 text-center">
            <LayoutTemplate className="mx-auto mb-3 size-10 text-accent-500" />
            <h3 className="text-base font-semibold text-neutral-800">Start your first poster</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-neutral-600">Begin from the AGU 2026 template (44 × 44 in, 3 columns, header artwork, references) and replace the content with yours.</p>
            <Button variant="primary" className="mt-4" onClick={() => useDialogs.getState().set({ newPoster: true })}>
              <Plus className="size-4" /> New poster
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(15.625rem,1fr))] gap-4">
            {projects.map((p) => (
              <ProjectCard key={p.slug} p={p} onChange={reload} />
            ))}
          </div>
        )}
      </div>
      <TrashDialog items={trash} onChange={reload} />
    </div>
  );
}

function TrashDialog({ items, onChange }: { items: TrashedProject[]; onChange: () => void }) {
  const open = useDialogs((s) => s.trashOpen);
  if (!open) return null;
  const close = () => useDialogs.getState().set({ trashOpen: false });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title="Trash"
      description="Deleted posters can be restored or permanently removed."
      wide
      footer={
        <>
          {items.length > 0 && (
            <Button
              variant="ghost"
              className="mr-auto text-red-600 hover:bg-red-50"
              onClick={() =>
                useDialogs.getState().set({
                  confirm: {
                    title: 'Empty trash permanently?',
                    body: `Permanently delete all ${items.length} poster${items.length === 1 ? '' : 's'} in trash? This cannot be undone.`,
                    confirm: 'Empty trash',
                    danger: true,
                    onConfirm: async () => {
                      await api.emptyTrash();
                      toast.success('Trash emptied');
                      onChange();
                      close();
                    },
                  },
                })
              }
            >
              Empty trash
            </Button>
          )}
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        </>
      }
    >
      {items.length ? (
        <div className="divide-y divide-neutral-100 rounded-md border border-neutral-200">
          {items.map((item) => (
            <div key={item.id} className="flex items-center gap-2 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-neutral-800">{item.title}</div>
                <div className="text-xs text-neutral-500">
                  {item.slug} · Deleted {item.deletedAt ? new Date(item.deletedAt).toLocaleString() : 'earlier'}
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  try {
                    const { slug } = await api.restoreTrash(item.id);
                    toast.success(`Restored as "${slug}"`);
                    onChange();
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              >
                <RotateCcw className="size-3.5" /> Restore
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="hover:bg-red-50 hover:text-red-600"
                aria-label={`Permanently delete ${item.title}`}
                onClick={async () => {
                  await api.deleteTrash(item.id);
                  toast.success('Deleted permanently');
                  onChange();
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-neutral-500">Trash is empty.</p>
      )}
    </Modal>
  );
}

function ProjectCard({ p, onChange }: { p: ProjectSummary; onChange: () => void }) {
  return (
    <div className="group relative overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs transition-shadow hover:shadow-md">
      <button className="block w-full text-left" onClick={() => navigate(`/p/${p.slug}`)}>
        <div className="flex aspect-[5/3] items-center justify-center overflow-hidden border-b border-neutral-100 bg-neutral-100">
          {p.hasThumb ? <img src={urls.thumb(p.slug, p.updated)} alt="" className="h-full w-full object-cover object-top" /> : <LayoutTemplate className="size-10 text-neutral-300" />}
        </div>
        <div className="p-3">
          <div className="line-clamp-2 text-[0.8125rem] font-medium text-neutral-800">{p.title}</div>
          <div className="mt-1 truncate text-xs text-neutral-500">
            <span className="font-mono text-[0.6875rem] text-neutral-400">{p.slug}</span> · {new Date(p.updated).toLocaleString()}
          </div>
        </div>
      </button>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger className="absolute top-2 right-2 rounded-md bg-white/90 p-1 text-neutral-600 opacity-75 shadow transition-opacity group-hover:opacity-100 focus:opacity-100 data-[state=open]:opacity-100" aria-label="Poster options">
          <MoreHorizontal className="size-4" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" className="z-50 min-w-40 rounded-lg border border-neutral-200 bg-white p-1 shadow-xl">
            <DropdownMenu.Item
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[0.8125rem] outline-none data-[highlighted]:bg-accent-50"
              onSelect={async () => {
                const { slug } = await api.duplicateProject(p.slug, `${p.slug} copy`);
                toast.success('Duplicated');
                onChange();
                void slug;
              }}
            >
              <Copy className="size-3.5" /> Duplicate
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[0.8125rem] text-red-600 outline-none data-[highlighted]:bg-red-50"
              onSelect={() =>
                useDialogs.getState().set({
                  confirm: {
                    title: 'Move poster to trash?',
                    body: `"${p.title}" is moved to the .trash folder next to the projects folder; you can recover it from there.`,
                    confirm: 'Move to trash',
                    danger: true,
                    onConfirm: async () => {
                      await api.deleteProject(p.slug);
                      onChange();
                    },
                  },
                })
              }
            >
              <Trash2 className="size-3.5" /> Delete
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}

/** Global dialogs for creating and importing posters (used from Home and the editor's File menu). */
export function ProjectDialogs() {
  const newOpen = useDialogs((s) => s.newPoster);
  const importOpen = useDialogs((s) => s.importOpen);
  return (
    <>
      {newOpen && <NewPosterDialog />}
      {importOpen && <ImportDialog />}
    </>
  );
}

function NewPosterDialog() {
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [name, setName] = useState('My poster');
  const [tpl, setTpl] = useState<string | null>(null);
  useEffect(() => {
    void api.templates().then((t) => {
      setTemplates(t);
      setTpl(t[0]?.id ?? null);
    });
  }, []);
  const [busy, setBusy] = useState(false);
  const close = () => useDialogs.getState().set({ newPoster: false });
  const create = async () => {
    setBusy(true);
    try {
      const { slug } = await api.createProject(name, tpl);
      close();
      navigate(`/p/${slug}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title="New poster"
      wide
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={create} disabled={busy || !name.trim()}>
            Create poster
          </Button>
        </>
      }
    >
      <label className="mb-4 block space-y-1">
        <span className="text-xs font-medium text-neutral-600">Name</span>
        <input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
      </label>
      <div className="mb-1 text-xs font-medium text-neutral-600">Start from</div>
      <div className="grid grid-cols-2 gap-3">
        {templates.map((t) => (
          <button key={t.id} onClick={() => setTpl(t.id)} className={cx('rounded-xl border p-3 text-left', tpl === t.id ? 'border-accent-500 ring-2 ring-accent-200' : 'border-neutral-200 hover:border-neutral-300')}>
            <div className="mb-2 flex aspect-[5/3] items-center justify-center overflow-hidden rounded-md border border-neutral-200 bg-neutral-50">
              <img src={`/api/templates/${t.id}/thumb`} alt="" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="text-sm font-medium text-neutral-800">{t.name}</div>
            <div className="text-xs text-neutral-500">{t.description}</div>
          </button>
        ))}
        <button onClick={() => setTpl(null)} className={cx('rounded-xl border p-3 text-left', tpl === null ? 'border-accent-500 ring-2 ring-accent-200' : 'border-neutral-200 hover:border-neutral-300')}>
          <div className="mb-2 flex aspect-[5/3] items-center justify-center rounded-md border border-dashed border-neutral-300 bg-neutral-50">
            <Plus className="size-6 text-neutral-400" />
          </div>
          <div className="text-sm font-medium text-neutral-800">Blank</div>
          <div className="text-xs text-neutral-500">3 empty columns with the AGU 2026 theme and header artwork</div>
        </button>
      </div>
    </Modal>
  );
}

function ImportDialog() {
  const folder = useRef<HTMLInputElement>(null);
  const zip = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [main, setMain] = useState<string>('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const close = () => useDialogs.getState().set({ importOpen: false });
  const pathOf = (f: File) => (f as any).webkitRelativePath || f.name;
  // A Poster Studio project folder (poster.json at its root) opens as it is: no main .tex to choose.
  const isProject = files.some((f) => /^[^/]+\/poster\.json$/.test(pathOf(f)) || /(^|\/)projects\/[^/]+\/poster\.json$/.test(pathOf(f)));
  const texFiles = isProject ? [] : files.filter((f) => /\.tex$/i.test(f.name));

  const choose = (list: FileList | null) => {
    const fs = [...(list ?? [])].filter((f) => !/(^|\/)(\.git|node_modules)\//.test(pathOf(f)));
    setFiles(fs);
    const tex = fs.filter((f) => /\.tex$/i.test(f.name));
    setMain(tex.length === 1 ? pathOf(tex[0]) : '');
    if (!name) setName((pathOf(fs[0] ?? { name: '' } as File).split('/')[0] || 'Imported poster').replace(/(-standalone)?\.zip$/i, ''));
  };
  const run = async () => {
    setBusy(true);
    try {
      const r = await api.importPoster(files, files.map(pathOf), name || 'Imported poster', main || undefined);
      setReport(r);
    } catch (e) {
      toast.error(`Import failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  if (report)
    return (
      <Modal
        open
        onOpenChange={(o) => !o && close()}
        title={report.kind === 'project' ? 'Poster opened' : 'Import finished'}
        footer={
          <Button
            variant="primary"
            onClick={() => {
              close();
              navigate(`/p/${report.slug}`);
            }}
          >
            Open poster
          </Button>
        }
      >
        {report.kind === 'project' ? (
          <p className="text-sm text-neutral-700">The Poster Studio project was copied as it was: poster, images, references and saved versions.</p>
        ) : (
          <p className="text-sm text-neutral-700">
            <strong>{report.converted}</strong> items were converted into editable content.
            {report.raw.length > 0 && (
              <>
                {' '}
                <strong>{report.raw.length}</strong> parts were kept as raw LaTeX (nothing is lost; you can edit them as code).
              </>
            )}
          </p>
        )}
        {report.warnings.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-neutral-600">
            {report.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        )}
        {report.kind === 'latex' && (
          <p className="mt-3 rounded-md bg-amber-50 p-2 text-xs text-amber-900">For safety, imported custom LaTeX (macros, preamble, raw parts) only compiles after you allow it in the Advanced tab.</p>
        )}
      </Modal>
    );

  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title="Import a poster"
      description="A LaTeX poster: its folder (with the .tex, images, .bib and theme files) or a .zip of it. A Poster Studio poster: the ZIP made by Export ZIP, or the poster's folder."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!files.length || busy || (texFiles.length > 1 && !main)} onClick={run}>
            {busy ? 'Importing…' : 'Import'}
          </Button>
        </>
      }
    >
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => folder.current?.click()}>
          Choose folder…
        </Button>
        <Button variant="secondary" onClick={() => zip.current?.click()}>
          Choose .zip…
        </Button>
        <input ref={folder} type="file" className="hidden" {...({ webkitdirectory: '', directory: '' } as any)} onChange={(e) => choose(e.target.files)} />
        <input ref={zip} type="file" accept=".zip" className="hidden" onChange={(e) => choose(e.target.files)} />
      </div>
      {files.length > 0 && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-neutral-600">{files.length} files selected.</p>
          {texFiles.length > 1 && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-neutral-600">Main .tex file</span>
              <select className={inputCls} value={main} onChange={(e) => setMain(e.target.value)}>
                <option value="">Choose…</option>
                {texFiles.map((f) => (
                  <option key={pathOf(f)} value={pathOf(f)}>
                    {pathOf(f)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-600">Poster name</span>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
      )}
    </Modal>
  );
}
