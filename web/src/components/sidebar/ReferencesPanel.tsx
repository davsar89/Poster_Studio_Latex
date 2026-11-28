import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Plus, Quote, Search } from 'lucide-react';
import { bibAuthors, cleanTex, collectCitations, parseBib, type BibEntry } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { useDialogs } from '../../store/dialogs';
import { api } from '../../api';
import { renderMath } from '../../lib/poster';
import { Button, Modal, Segmented, cx, inputCls } from '../ui/primitives';
import { PanelTitle } from './Sidebar';

export function matchEntry(e: BibEntry, q: string) {
  if (!q) return true;
  const hay = `${e.key} ${cleanTex(e.fields.author)} ${cleanTex(e.fields.title)} ${e.fields.year ?? ''}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

function InlineMathTitle({ text }: { text: string }) {
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((s, i) =>
        s.startsWith('$') && s.endsWith('$') && s.length > 2 ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: renderMath(s.slice(1, -1), false, {}) }} />
        ) : (
          <span key={i}>{s}</span>
        ),
      )}
    </>
  );
}

/** Deduplicate BibTeX entries by key (keeping first, matching BibTeX) and report duplicate keys. */
export function uniqueBibEntries(bib: BibEntry[]): { entries: BibEntry[]; duplicates: string[] } {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const entries: BibEntry[] = [];
  for (const e of bib) {
    if (seen.has(e.key)) {
      if (!duplicates.includes(e.key)) duplicates.push(e.key);
    } else {
      seen.add(e.key);
      entries.push(e);
    }
  }
  return { entries, duplicates };
}

export function EntryLine({ e }: { e: BibEntry }) {
  const authors = bibAuthors(e);
  return (
    <>
      <span className="block truncate text-[0.7812rem] font-medium text-neutral-800">
        {authors[0] ?? e.key}
        {authors.length > 1 && ' et al.'} {e.fields.year && <span className="font-normal text-neutral-500">({e.fields.year})</span>}
      </span>
      <span className="line-clamp-2 block text-[0.6875rem] leading-snug text-neutral-500">
        <InlineMathTitle text={cleanTex(e.fields.title) || e.key} />
      </span>
    </>
  );
}

export function ReferencesPanel() {
  const poster = useDoc((s) => s.poster)!;
  const bib = useUI((s) => s.bib);
  const editor = useDialogs((s) => s.activeEditor);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'cited' | 'unused'>('all');
  const [adding, setAdding] = useState(false);
  const [dialogMode, setDialogMode] = useState<'add' | 'edit'>('add');
  const { entries: uniqueBib, duplicates } = useMemo(() => uniqueBibEntries(bib), [bib]);
  const cited = useMemo(() => new Set(collectCitations(poster)), [poster]);
  const list = uniqueBib.filter((e) => matchEntry(e, q) && (filter === 'all' || (filter === 'cited') === cited.has(e.key)));

  const cite = (key: string) => {
    if (!editor) return void toast('Click into a text first (double-click it), then pick a reference to cite it there.');
    editor.chain().focus().insertContent([{ type: 'text', text: ' ' }, { type: 'citation', attrs: { keys: [key] } }]).run();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col p-2">
      <PanelTitle
        title="References"
        hint={`${uniqueBib.length} entries in refs.bib · ${cited.size} cited. While editing text, click an entry (or type @) to cite it.`}
        right={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setDialogMode('add');
              setAdding(true);
            }}
          >
            <Plus className="size-3.5" /> Add
          </Button>
        }
      />
      {duplicates.length > 0 && (
        <div className="mb-2 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[0.6875rem] text-amber-900">
          <AlertTriangle className="mt-0.5 size-3.5 flex-none text-amber-600" />
          <div className="min-w-0 flex-1">
            {duplicates.length} duplicate key{duplicates.length === 1 ? '' : 's'} in refs.bib ({duplicates.slice(0, 3).join(', ')}
            {duplicates.length > 3 ? '…' : ''}).{' '}
            <button
              className="font-medium underline"
              onClick={() => {
                setDialogMode('edit');
                setAdding(true);
              }}
            >
              Edit file
            </button>
          </div>
        </div>
      )}
      <div className="relative mb-2">
        <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-neutral-400" />
        <input className={cx(inputCls, 'pl-7')} placeholder="Search author, title, year…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb-2">
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'cited', label: 'Cited' },
            { value: 'unused', label: 'Not cited' },
          ]}
        />
      </div>
      <div className="scroll-thin -mx-1 min-h-0 flex-1 overflow-auto px-1">
        {list.map((e, i) => (
          <button key={`${e.key}-${i}`} className="group flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-neutral-100" onClick={() => cite(e.key)} title={`${e.key}: click to cite`}>
            <span className="min-w-0 flex-1">
              <EntryLine e={e} />
            </span>
            {cited.has(e.key) ? <span className="mt-0.5 rounded bg-emerald-50 px-1 text-[0.625rem] text-emerald-700">cited</span> : <Quote className="mt-0.5 size-3.5 text-neutral-300 group-hover:text-accent-600" />}
          </button>
        ))}
        {!list.length && <p className="py-6 text-center text-xs text-neutral-500">{uniqueBib.length ? 'No matches' : 'No references yet. Click "Add" to paste BibTeX.'}</p>}
      </div>
      <AddBibDialog open={adding} initialMode={dialogMode} onOpenChange={setAdding} />
    </div>
  );
}

function AddBibDialog({ open, initialMode, onOpenChange }: { open: boolean; initialMode: 'add' | 'edit'; onOpenChange: (o: boolean) => void }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'add' | 'edit'>('add');
  const bibText = useUI((s) => s.bibText);
  const parsed = useMemo(() => parseBib(text), [text]);
  const save = async () => {
    const slug = useDoc.getState().slug!;
    const next = mode === 'add' ? `${bibText.trimEnd()}\n\n${text.trim()}\n` : text;
    try {
      const { entries } = await api.saveBib(slug, next);
      useUI.getState().set({ bib: entries, bibText: next });
      toast.success(mode === 'add' ? `Added ${parsed.length} reference${parsed.length === 1 ? '' : 's'}` : 'refs.bib saved');
      setText('');
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (o) {
          setMode(initialMode);
          setText(initialMode === 'edit' ? bibText : '');
        }
      }}
      title="References (BibTeX)"
      description="Paste entries exported from Zotero, Google Scholar, Mendeley or a journal page."
      wide
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={mode === 'add' && !parsed.length}>
            {mode === 'add' ? `Add ${parsed.length || ''} entr${parsed.length === 1 ? 'y' : 'ies'}` : 'Save refs.bib'}
          </Button>
        </>
      }
    >
      <div className="mb-3 w-64">
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setText(m === 'edit' ? bibText : '');
          }}
          options={[
            { value: 'add', label: 'Paste new entries' },
            { value: 'edit', label: 'Edit whole file' },
          ]}
        />
      </div>
      <textarea
        className={cx(inputCls, 'h-80 font-mono text-xs')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'@article{key2024,\n  author = {Last, First and Other, Person},\n  title = {Title},\n  journal = {Journal},\n  year = {2024}\n}'}
        spellCheck={false}
      />
      <p className="mt-2 text-xs text-neutral-500">{parsed.length} entr{parsed.length === 1 ? 'y' : 'ies'} recognised.</p>
    </Modal>
  );
}
