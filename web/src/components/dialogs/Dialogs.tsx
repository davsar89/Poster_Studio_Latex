import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Check, CheckCircle2, Search, Trash2, Upload, X, AlertTriangle } from 'lucide-react';
import { useDialogs } from '../../store/dialogs';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { api, urls, type ToolInfo } from '../../api';
import { uploadFiles } from '../../lib/actions';
import { bibWritten } from '../../lib/bib';
import { downloadFinal, downloadFinalPng, saveNow } from '../../lib/session';
import { matchEntry, EntryLine, uniqueBibEntries } from '../sidebar/ReferencesPanel';
import { Button, Field, Kbd, Modal, NumberInput, Select, cx, inputCls } from '../ui/primitives';
import { MathDialog } from './MathDialog';
import { FindReplaceBar } from './FindReplaceDialog';
import { RawEditor } from '../inspector/RawEditor';

export function Dialogs() {
  return (
    <>
      <MathDialog />
      <CiteDialog />
      <AssetDialog />
      <PromptDialog />
      <ConfirmDialog />
      <TexDialog />
      <ShortcutsDialog />
      <VersionsDialog />
      <SetupDialog />
      <ExportOptionsDialog />
      <SaveTemplateDialog />
      <FindReplaceBar />
    </>
  );
}

function CiteDialog() {
  const req = useDialogs((s) => s.cite);
  const bib = useUI((s) => s.bib);
  const [q, setQ] = useState('');
  const [keys, setKeys] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (req) {
      setKeys(req.keys);
      setQ('');
      setActive(0);
    }
  }, [req]);
  const uniqueBib = useMemo(() => uniqueBibEntries(bib).entries, [bib]);
  const list = useMemo(() => uniqueBib.filter((e) => matchEntry(e, q)).slice(0, 80), [uniqueBib, q]);
  if (!req) return null;
  const close = () => useDialogs.getState().set({ cite: null });
  const done = (k = keys) => {
    if (k.length) req.onSave(k);
    close();
  };
  const toggle = (key: string) => setKeys((ks) => (ks.includes(key) ? ks.filter((x) => x !== key) : [...ks, key]));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title="Cite"
      description="Search your references. Enter picks the highlighted one; click several to cite them together."
      wide
      footer={
        <>
          {req.onRemove && (
            <Button
              variant="ghost"
              className="mr-auto text-red-600 hover:bg-red-50"
              onClick={() => {
                req.onRemove!();
                close();
              }}
            >
              Remove citation
            </Button>
          )}
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!keys.length} onClick={() => done()}>
            Cite {keys.length > 1 ? `${keys.length} sources` : ''}
          </Button>
        </>
      }
    >
      <div className="relative mb-2">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-neutral-400" />
        <input
          autoFocus
          className={cx(inputCls, 'py-2 pl-8 text-sm')}
          placeholder="Author, title, year or key…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(list.length - 1, a + 1));
            if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
            if (e.key === 'Enter' && list[active]) {
              e.preventDefault();
              const k = keys.includes(list[active].key) ? keys : [...keys, list[active].key];
              done(k);
            }
          }}
        />
      </div>
      {keys.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1">
          {keys.map((k) => (
            <span key={k} className="flex items-center gap-1 rounded-full bg-accent-100 py-0.5 pr-1 pl-2 text-xs text-accent-900">
              {k}
              <button onClick={() => toggle(k)} aria-label={`Remove ${k}`} className="rounded-full p-0.5 hover:bg-accent-200">
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="max-h-[50vh] overflow-auto rounded-md border border-neutral-200">
        {list.map((e, i) => (
          <button
            key={`${e.key}-${i}`}
            onClick={() => toggle(e.key)}
            onMouseEnter={() => setActive(i)}
            className={cx('flex w-full items-start gap-2 border-b border-neutral-100 px-3 py-2 text-left last:border-0', i === active && 'bg-accent-50')}
          >
            <span className={cx('mt-0.5 flex size-4 flex-none items-center justify-center rounded border', keys.includes(e.key) ? 'border-accent-600 bg-accent-600 text-white' : 'border-neutral-300')}>
              {keys.includes(e.key) && <Check className="size-3" />}
            </span>
            <span className="min-w-0 flex-1">
              <EntryLine e={e} />
            </span>
            <span className="font-mono text-[0.625rem] text-neutral-400">{e.key}</span>
          </button>
        ))}
        {!list.length && <p className="p-6 text-center text-xs text-neutral-500">{bib.length ? 'No matching references.' : 'No references yet: add BibTeX in the References panel.'}</p>}
      </div>
    </Modal>
  );
}

function AssetDialog() {
  const req = useDialogs((s) => s.asset);
  const slug = useDoc((s) => s.slug);
  const assets = useUI((s) => s.assets);
  const v = useUI((s) => s.assetsVersion);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  if (!req || !slug) return null;
  const close = () => useDialogs.getState().set({ asset: null });
  const pick = (name: string) => {
    req.onPick(name);
    close();
  };
  const list = assets.filter((a) => a.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title="Choose an image"
      description="Pick one from this poster, or upload a new one (PNG, JPG, PDF, EPS or SVG)."
      wide
      footer={
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
      }
    >
      <div
        className="mb-3 flex items-center gap-2"
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          const names = await uploadFiles([...e.dataTransfer.files]);
          if (names[0]) pick(names[0]);
        }}
      >
        <Button variant="primary" onClick={() => input.current?.click()}>
          <Upload className="size-4" /> Upload from computer…
        </Button>
        <span className="text-xs text-neutral-500">or drop a file here</span>
        <input
          ref={input}
          type="file"
          accept=".png,.jpg,.jpeg,.pdf,.eps,.svg,.gif,.webp,.tif,.tiff"
          className="hidden"
          onChange={async (e) => {
            const names = await uploadFiles([...(e.target.files ?? [])]);
            if (names[0]) pick(names[0]);
          }}
        />
        <div className="relative ml-auto w-56">
          <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-neutral-400" />
          <input className={cx(inputCls, 'pl-7')} placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {list.map((a) => (
          <button
            key={a.name}
            onClick={() => pick(a.name)}
            className={cx('overflow-hidden rounded-lg border text-left hover:border-accent-500 hover:shadow', req.current === a.name ? 'border-accent-500 ring-2 ring-accent-200' : 'border-neutral-200')}
          >
            <div className="flex aspect-[4/3] items-center justify-center bg-[repeating-conic-gradient(#f5f5f5_0_25%,#fff_0_50%)] [background-size:12px_12px]">
              <img src={urls.preview(slug, a.name, v)} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="truncate px-2 py-1 text-[0.6875rem] text-neutral-700">{a.name}</div>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function PromptDialog() {
  const req = useDialogs((s) => s.prompt);
  const [v, setV] = useState('');
  useEffect(() => setV(req?.value ?? ''), [req]);
  if (!req) return null;
  const close = () => useDialogs.getState().set({ prompt: null });
  const save = () => {
    req.onSave(v);
    close();
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title={req.title}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            OK
          </Button>
        </>
      }
    >
      <label className="block space-y-1">
        <span className="text-xs font-medium text-neutral-600">{req.label}</span>
        {req.multiline ? (
          <textarea autoFocus className={cx(inputCls, 'h-32', req.mono && 'font-mono text-xs')} value={v} onChange={(e) => setV(e.target.value)} />
        ) : (
          <input autoFocus className={cx(inputCls, req.mono && 'font-mono text-xs')} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        )}
      </label>
    </Modal>
  );
}

function ConfirmDialog() {
  const req = useDialogs((s) => s.confirm);
  if (!req) return null;
  const close = () => useDialogs.getState().set({ confirm: null });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title={req.title}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant={req.danger ? 'danger' : 'primary'}
            onClick={() => {
              req.onConfirm();
              close();
            }}
          >
            {req.confirm}
          </Button>
        </>
      }
    >
      <p className="text-sm text-neutral-700">{req.body}</p>
    </Modal>
  );
}

function TexDialog() {
  const open = useDialogs((s) => s.texSource);
  const slug = useDoc((s) => s.slug);
  const [tex, setTex] = useState('');
  useEffect(() => {
    if (open && slug)
      void import('../../lib/session').then(({ saveNow }) =>
        saveNow()
          .then(() => api.tex(slug))
          .then(setTex)
          .catch((e) => setTex(`% ${e.message}`)),
      );
  }, [open, slug]);
  if (!open) return null;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && useDialogs.getState().set({ texSource: false })}
      title="Generated LaTeX"
      description="Read-only view of poster.tex as it is compiled. Edit the poster in the editor, or use Raw LaTeX elements for custom code."
      wide
      footer={
        <Button
          variant="secondary"
          onClick={() => {
            void navigator.clipboard.writeText(tex);
            toast.success('Copied');
          }}
        >
          Copy
        </Button>
      }
    >
      <RawEditor value={tex} onChange={() => undefined} height="60vh" />
    </Modal>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Ctrl+Z', 'Undo the last change'],
  ['Ctrl+Shift+Z  /  Ctrl+Y', 'Redo (undo the undo)'],
  ['Ctrl+F', 'Find & replace across the poster'],
  ['Enter  /  double-click', 'Edit the selected text, equation or image'],
  ['Esc', 'Stop editing / deselect'],
  ['Del  /  Backspace', 'Delete the selected item (Ctrl+Z brings it back)'],
  ['Ctrl+D', 'Duplicate'],
  ['Alt+↑  /  Alt+↓', 'Move the selected item up or down'],
  ['F', 'Zoom to the selected section'],
  ['Ctrl+0', 'Fit the poster in the window'],
  ['Ctrl + mouse wheel', 'Zoom around the pointer'],
  ['Space + drag  /  Middle drag', 'Pan the canvas'],
  ['Ctrl+\\', 'Toggle side panels'],
  ['Ctrl+Enter', 'Build the PDF'],
  ['Ctrl+S', 'Save a named version'],
  ['Ctrl+B / I / U', 'Bold / italic / underline (while editing text)'],
  ['Ctrl+M', 'Inline math (while editing text)'],
  ['@', 'Cite a reference (while editing text)'],
  ['Tab / Shift+Tab', 'Nest / un-nest a bullet point'],
];

function ShortcutsDialog() {
  const open = useUI((s) => s.shortcutsOpen);
  return (
    <Modal open={open} onOpenChange={(o) => useUI.getState().set({ shortcutsOpen: o })} title="Keyboard shortcuts">
      <table className="w-full text-sm">
        <tbody>
          {SHORTCUTS.map(([k, d]) => (
            <tr key={k} className="border-b border-neutral-100 last:border-0">
              <td className="py-1.5 pr-4 whitespace-nowrap">
                {k.split('  /  ').map((x, i) => (
                  <span key={x}>
                    {i > 0 && <span className="mx-1 text-neutral-400">/</span>}
                    <Kbd>{x}</Kbd>
                  </span>
                ))}
              </td>
              <td className="py-1.5 text-neutral-700">{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

function VersionsDialog() {
  const open = useDialogs((s) => s.versions);
  const slug = useDoc((s) => s.slug);
  const [list, setList] = useState<string[]>([]);
  const load = () => {
    if (slug) void api.snapshots(slug).then(setList);
  };
  useEffect(() => {
    if (open && slug) load();
  }, [open, slug]);
  if (!open || !slug) return null;
  const close = () => useDialogs.getState().set({ versions: false });
  const restore = async (name: string) => {
    try {
      const [p, bibRes] = await Promise.all([api.readSnapshot(slug, name), api.readSnapshotBib(slug, name).catch(() => ({ text: null }))]);
      // Poster and refs.bib in one undo step: Ctrl+Z brings both back.
      useDoc.getState().apply('Restore version', (d) => Object.assign(d, p), bibRes.text !== null ? { bib: bibRes.text } : undefined);
      await bibWritten();
      toast.success('Version restored. Ctrl+Z to go back.');
      close();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const remove = async (name: string) => {
    try {
      await api.deleteSnapshot(slug, name);
      load();
      toast.success('Version deleted');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const fmt = (n: string) => {
    const [stamp, ...label] = n.replace(/\.json$/, '').split('_');
    const d = stamp.replace(/T(\d\d)-(\d\d)-(\d\d)-\d+Z/, 'T$1:$2:$3Z');
    const date = new Date(d);
    return { date: isNaN(+date) ? stamp : date.toLocaleString(), label: label.join(' ').replace(/-/g, ' ') };
  };
  return (
    <Modal open onOpenChange={(o) => !o && close()} title="Versions" description="Named versions you saved with Ctrl+S (includes refs.bib). Restoring is undoable.">
      {list.length ? (
        <div className="divide-y divide-neutral-100 rounded-md border border-neutral-200">
          {list.map((n) => {
            const f = fmt(n);
            return (
              <div key={n} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-neutral-800">{f.label || 'Unnamed version'}</div>
                  <div className="text-xs text-neutral-500">{f.date}</div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void restore(n)}>
                  Restore
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${f.label || n}`} className="hover:bg-red-50 hover:text-red-600" onClick={() => void remove(n)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-neutral-500">No saved versions yet. Press Ctrl+S to save one.</p>
      )}
    </Modal>
  );
}

function SetupDialog() {
  const open = useDialogs((s) => s.setupOpen);
  const [tools, setTools] = useState<ToolInfo[] | null>(null);
  useEffect(() => {
    if (open) void api.setup().then(setTools).catch((e) => toast.error(e.message));
  }, [open]);
  if (!open) return null;
  const close = () => useDialogs.getState().set({ setupOpen: false });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title="LaTeX & tool setup"
      description="External command-line tools used by Poster Studio to compile PDFs, convert EPS figures, and render previews."
      footer={
        <Button variant="primary" onClick={close}>
          Done
        </Button>
      }
    >
      {!tools ? (
        <p className="py-4 text-sm text-neutral-500">Checking installed tools…</p>
      ) : (
        <div className="divide-y divide-neutral-100 rounded-md border border-neutral-200">
          {tools.map((t) => (
            <div key={t.name} className="flex items-start gap-2.5 px-3 py-2.5">
              {t.found ? <CheckCircle2 className="mt-0.5 size-4 flex-none text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-4 flex-none text-amber-500" />}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-neutral-800">{t.name}</div>
                <div className="truncate text-xs text-neutral-500">{t.found ? t.version || 'Available' : t.hint || 'Not found on PATH'}</div>
              </div>
              <span className={cx('rounded-full px-2 py-0.5 text-[0.6875rem] font-medium', t.found ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800')}>
                {t.found ? 'OK' : 'Missing'}
              </span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function ExportOptionsDialog() {
  const open = useDialogs((s) => s.exportOptions);
  const poster = useDoc((s) => s.poster);
  const [marginCm, setMarginCm] = useState(1.6);
  const [dpi, setDpi] = useState<'100' | '150' | '200' | '300'>('150');
  if (!open || !poster) return null;
  const close = () => useDialogs.getState().set({ exportOptions: false });
  const totalW = poster.theme.size.widthCm + 2 * marginCm;
  const totalH = poster.theme.size.heightCm + 2 * marginCm;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title="Custom PDF margin & PNG export"
      description="Export a print PDF with any white border, or render a high-resolution PNG image for slides and virtual portals."
      footer={
        <Button variant="ghost" onClick={close}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-neutral-200 p-3 space-y-2.5">
          <div className="text-xs font-semibold text-neutral-800">Print PDF with custom white margin</div>
          <Field
            label="Margin around all sides"
            hint={`Final page size: ${totalW.toFixed(2)} × ${totalH.toFixed(2)} cm (${(totalW / 2.54).toFixed(2)} × ${(totalH / 2.54).toFixed(2)} in)`}
          >
            <NumberInput value={marginCm} min={0} max={20} step={0.1} suffix="cm" onCommit={setMarginCm} />
          </Field>
          <Button
            variant="primary"
            onClick={() => {
              close();
              void downloadFinal(marginCm);
            }}
          >
            Download Print PDF ({marginCm} cm margin)
          </Button>
        </div>
        <div className="rounded-lg border border-neutral-200 p-3 space-y-2.5">
          <div className="text-xs font-semibold text-neutral-800">High-resolution PNG image</div>
          <Field label="Resolution" hint="Uses Ghostscript to rasterize the compiled full-quality PDF.">
            <Select
              value={dpi}
              onChange={setDpi}
              options={[
                { value: '100', label: '100 dpi (fast, lightweight preview)' },
                { value: '150', label: '150 dpi (recommended for slides & web)' },
                { value: '200', label: '200 dpi (sharp virtual poster / iPoster)' },
                { value: '300', label: '300 dpi (maximum detail, large file)' },
              ]}
            />
          </Field>
          <Button
            variant="secondary"
            onClick={() => {
              close();
              void downloadFinalPng(Number(dpi));
            }}
          >
            Download PNG ({dpi} dpi)
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function SaveTemplateDialog() {
  const open = useDialogs((s) => s.saveTemplateOpen);
  const slug = useDoc((s) => s.slug);
  const title = useDoc((s) => s.poster?.meta.title ?? '');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setName(title.split('\n')[0].slice(0, 50) || slug || 'My template');
      setDesc('');
    }
  }, [open, slug, title]);
  if (!open || !slug) return null;
  const close = () => useDialogs.getState().set({ saveTemplateOpen: false });
  const save = async () => {
    setBusy(true);
    try {
      await saveNow();
      await api.saveTemplate(slug, name, desc);
      toast.success(`Saved template "${name}". Available in File › New poster.`);
      close();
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
      title="Save as template"
      description="Create a reusable template from this poster (includes theme, layout, images and bibliography)."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !name.trim()} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save template'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Template name">
          <input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void save()} />
        </Field>
        <Field label="Description (optional)">
          <input className={inputCls} value={desc} placeholder="e.g. 3-column lab poster with university header" onChange={(e) => setDesc(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
