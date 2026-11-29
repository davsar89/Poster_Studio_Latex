import { DropdownMenu } from 'radix-ui';
import { AlertTriangle, Archive, Check, ChevronDown, CircleAlert, CloudOff, Download, FileText, Home, Loader2, PanelLeft, PanelRight, PenLine, Redo2, RefreshCw, Save, Search, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useDoc, undoLabel, redoLabel } from '../store/doc';
import { useUI, type ViewMode } from '../store/ui';
import { useDialogs } from '../store/dialogs';
import { compileNow, downloadFile, downloadFinal, downloadFinalPng, downloadStandalone, saveNow } from '../lib/session';
import { urls } from '../api';
import { ELEMENT_KINDS } from './InsertMenu';
import { deleteById, duplicateById, insertBlock, insertElement, saveVersion } from '../lib/actions';
import { Button, IconButton, Segmented, Tip, cx } from './ui/primitives';
import { navigate } from '../lib/nav';
import { useBuildFingerprint } from '../lib/hash';
import { usePendingEdits } from '../lib/pendingEdits';
import { UiScaleControl } from './UiScaleControl';

export function TopBar() {
  const slug = useDoc((s) => s.slug)!;
  const title = useDoc((s) => s.poster?.meta.title ?? '');
  const undoL = useDoc(undoLabel);
  const redoL = useDoc(redoLabel);
  const view = useUI((s) => s.view);
  const sel = useUI((s) => s.selectedId);
  const leftOpen = useUI((s) => s.leftOpen);
  const rightOpen = useUI((s) => s.rightOpen);
  const autoCompile = useUI((s) => s.autoCompile);
  const syncScroll = useUI((s) => s.syncScroll);

  return (
    <header className="flex h-12 flex-none items-center gap-1 border-b border-neutral-200 bg-white px-2">
      <IconButton label="All posters" onClick={() => navigate('/')}>
        <Home className="size-4" />
      </IconButton>
      <div className="mr-2 ml-1 max-w-[20vw] min-w-0 truncate text-[0.8125rem] font-semibold text-neutral-800" title={title}>
        {title.split('\n')[0] || slug}
      </div>

      <Menu label="File">
        <Item onSelect={() => useDialogs.getState().set({ newPoster: true })}>New poster…</Item>
        <Item onSelect={() => navigate('/')}>Open poster…</Item>
        <Item onSelect={() => useDialogs.getState().set({ importOpen: true })}>Import poster (LaTeX or Poster Studio ZIP)…</Item>
        <Item onSelect={() => useDialogs.getState().set({ saveTemplateOpen: true })}>Save as template…</Item>
        <Sep />
        <Item onSelect={saveVersion} shortcut="Ctrl+S">
          Save version…
        </Item>
        <Item onSelect={() => useDialogs.getState().set({ versions: true })}>Versions…</Item>
        <Sep />
        <Item onSelect={() => compileNow('draft')} shortcut="Ctrl+Enter">
          Build PDF preview
        </Item>
        <Item onSelect={() => downloadFinal()}>Download print PDF (full quality)</Item>
        <Item onSelect={() => void downloadFile(urls.pdf(slug, 'draft', Date.now(), true), `${slug}-draft.pdf`)}>Download preview PDF</Item>
        <Item onSelect={() => downloadFinal(1.6)}>Download print PDF with 1.6 cm margin</Item>
        <Item onSelect={() => useDialogs.getState().set({ exportOptions: true })}>Custom margin PDF / PNG export…</Item>
        <Item onSelect={() => void downloadStandalone()}>Export full standalone ZIP</Item>
        <Item onSelect={() => void downloadFile(urls.zip(slug), `${slug}-latex.zip`, true)}>Export LaTeX project (.zip)</Item>
        <Item onSelect={() => useDialogs.getState().set({ texSource: true })}>View generated LaTeX</Item>
      </Menu>

      <Menu label="Edit">
        <Item onSelect={() => useDoc.getState().undo()} disabled={!undoL} shortcut="Ctrl+Z">
          {undoL ? `Undo: ${undoL}` : 'Undo'}
        </Item>
        <Item onSelect={() => useDoc.getState().redo()} disabled={!redoL} shortcut="Ctrl+Shift+Z">
          {redoL ? `Redo: ${redoL}` : 'Redo'}
        </Item>
        <Sep />
        <Item onSelect={() => useDialogs.getState().set({ findOpen: true })} shortcut="Ctrl+F">
          Find &amp; replace…
        </Item>
        <Sep />
        <Item onSelect={() => sel && duplicateById(sel)} disabled={!sel} shortcut="Ctrl+D">
          Duplicate
        </Item>
        <Item onSelect={() => sel && deleteById(sel)} disabled={!sel} shortcut="Del">
          Delete
        </Item>
        <Item onSelect={() => useUI.getState().select(null)} disabled={!sel} shortcut="Esc">
          Deselect
        </Item>
      </Menu>

      <Menu label="Insert">
        {ELEMENT_KINDS.map((k) => (
          <Item key={k.type} onSelect={() => insertElement(k.type)}>
            <k.icon className="size-4 text-neutral-500" /> {k.label}
          </Item>
        ))}
        <Sep />
        <Item onSelect={insertBlock}>Section</Item>
      </Menu>

      <Menu label="View">
        <Item onSelect={() => useUI.getState().set({ view: 'preview' })}>Layout preview</Item>
        <Item onSelect={() => useUI.getState().set({ view: 'pdf' })}>Compiled PDF</Item>
        <Item onSelect={() => useUI.getState().set({ view: 'split' })}>Side by side</Item>
        <Sep />
        <Item onSelect={() => useUI.getState().set({ fit: true })} shortcut="Ctrl+0">
          Fit poster to window
        </Item>
        <Item onSelect={() => sel && useUI.getState().focus(sel)} disabled={!sel} shortcut="F">
          Zoom to selection
        </Item>
        <Sep />
        <Item onSelect={() => useUI.getState().set({ leftOpen: !leftOpen })}>{leftOpen ? '✓ ' : ''}Left sidebar</Item>
        <Item onSelect={() => useUI.getState().set({ rightOpen: !rightOpen })}>{rightOpen ? '✓ ' : ''}Right inspector</Item>
        <Item onSelect={() => useUI.getState().set({ syncScroll: !syncScroll })}>{syncScroll ? '✓ ' : ''}Sync scroll in side-by-side view</Item>
        <Item onSelect={() => useUI.getState().set({ autoCompile: !autoCompile })}>
          {autoCompile ? '✓ ' : ''}Auto-update PDF while editing
        </Item>
        <Sep />
        <div className="px-2.5 py-1">
          <UiScaleControl />
        </div>
      </Menu>

      <Menu label="Help">
        <Item onSelect={() => useUI.getState().set({ shortcutsOpen: true })} shortcut="?">
          Keyboard shortcuts
        </Item>
        <Item onSelect={() => useDialogs.getState().set({ setupOpen: true })}>Check LaTeX setup…</Item>
      </Menu>

      <div className="ml-1 flex items-center">
        <IconButton label={undoL ? `Undo: ${undoL}` : 'Nothing to undo'} shortcut="Ctrl+Z" disabled={!undoL} onClick={() => useDoc.getState().undo()}>
          <Undo2 className="size-4" />
        </IconButton>
        <IconButton label={redoL ? `Redo: ${redoL}` : 'Nothing to redo'} shortcut="Ctrl+Shift+Z" disabled={!redoL} onClick={() => useDoc.getState().redo()}>
          <Redo2 className="size-4" />
        </IconButton>
        <IconButton label="Find & replace" shortcut="Ctrl+F" onClick={() => useDialogs.getState().set({ findOpen: !useDialogs.getState().findOpen })}>
          <Search className="size-4" />
        </IconButton>
        <IconButton label={leftOpen ? 'Collapse left panel' : 'Show left panel'} active={leftOpen} onClick={() => useUI.getState().set({ leftOpen: !leftOpen })}>
          <PanelLeft className="size-4" />
        </IconButton>
        <IconButton label={rightOpen ? 'Collapse inspector' : 'Show inspector'} active={rightOpen} onClick={() => useUI.getState().set({ rightOpen: !rightOpen })}>
          <PanelRight className="size-4" />
        </IconButton>
      </div>

      <div className="flex-1" />

      <div className="w-[14.375rem] shrink-0">
        <Segmented<ViewMode>
          value={view}
          onChange={(v) => useUI.getState().set({ view: v })}
          options={[
            { value: 'preview', label: 'Edit', title: 'Instant layout preview you can edit (approximate)' },
            { value: 'split', label: 'Edit + PDF', title: 'Preview and PDF side by side' },
            { value: 'pdf', label: 'PDF', title: 'The real LaTeX output (exact)' },
          ]}
        />
      </div>

      <div className="mx-2 h-6 w-px bg-neutral-200" />
      <SaveButton />
      <SaveStatus />
      <PdfStatus />
      <StandaloneExportButton />
      <DownloadMenu />
    </header>
  );
}

function Menu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="h-8 rounded-md px-2.5 text-[0.8125rem] text-neutral-700 hover:bg-neutral-100 data-[state=open]:bg-neutral-100">{label}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className="z-50 min-w-60 rounded-lg border border-neutral-200 bg-white p-1 shadow-xl">
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Item({ children, onSelect, shortcut, disabled }: { children: ReactNode; onSelect: () => void; shortcut?: string; disabled?: boolean }) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className="flex cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 text-[0.8125rem] text-neutral-800 outline-none select-none data-[disabled]:text-neutral-400 data-[highlighted]:bg-accent-50"
    >
      <span className="flex flex-1 items-center gap-2">{children}</span>
      {shortcut && <span className="text-[0.6875rem] text-neutral-400">{shortcut}</span>}
    </DropdownMenu.Item>
  );
}

const Sep = () => <DropdownMenu.Separator className="my-1 h-px bg-neutral-200" />;

function SaveButton() {
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await saveNow();
      const { saveError, revision, savedRevision } = useDoc.getState();
      if (saveError) toast.error(`Could not save: ${saveError}`);
      else if (revision === savedRevision) toast.success('All changes saved');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Tip label="Save changes now">
      <Button className="shrink-0" onClick={() => void save()} disabled={saving} aria-busy={saving}>
        {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save
      </Button>
    </Tip>
  );
}

function SaveStatus() {
  const dirty = useDoc((s) => s.revision !== s.savedRevision);
  const pending = usePendingEdits((s) => s.count > 0);
  const err = useDoc((s) => s.saveError);
  if (err)
    return (
      <Tip label={`Saving failed: ${err}. Your changes are kept in this tab; click Save to retry.`}>
        <span className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-1 text-xs text-red-700">
          <CloudOff className="size-3.5" /> Not saved
        </span>
      </Tip>
    );
  if (pending && !dirty)
    // text typed in a field, committed (and saved) when the field is left or on Save
    return (
      <Tip label="Your typing is saved when you leave the field (Tab, Enter or a click elsewhere) or click Save.">
        <span className="flex w-[4.625rem] items-center gap-1 px-1 text-xs text-amber-700" aria-live="polite">
          <PenLine className="size-3.5" /> Unsaved
        </span>
      </Tip>
    );
  return (
    <span className="flex w-[4.625rem] items-center gap-1 px-1 text-xs text-neutral-500" aria-live="polite">
      {dirty ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5 text-emerald-600" />}
      {dirty ? 'Saving…' : 'Saved'}
    </span>
  );
}

function PdfStatus() {
  const draft = useUI((s) => s.compile.draft);
  const final = useUI((s) => s.compile.final);
  const revision = useBuildFingerprint();
  const running = draft?.state === 'running' || draft?.state === 'queued' || final?.state === 'running' || final?.state === 'queued';
  const activeStep = draft?.state === 'running' || draft?.state === 'queued' ? draft.step : final?.step;
  const failed = draft?.state === 'failed' ? draft : final?.state === 'failed' ? final : null;
  const hasPdf = !!(draft?.pdfUpdated || final?.pdfUpdated);
  const current = (!!draft?.pdfUpdated && draft.pdfRevision === revision) || (!!final?.pdfUpdated && final.pdfRevision === revision);
  const active = current ? (final?.pdfRevision === revision ? final : draft) : failed ?? draft ?? final;
  const errors = active?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;
  const warnings = active?.diagnostics.filter((d) => d.severity === 'warning').length ?? 0;

  let pill: ReactNode;
  if (running)
    pill = (
      <span className="flex items-center gap-1.5 text-xs text-accent-700">
        <Loader2 className="size-3.5 animate-spin" /> <span className="max-w-40 truncate">{activeStep ?? 'Compiling…'}</span>
      </span>
    );
  else if (failed)
    pill = (
      <button onClick={() => useUI.getState().set({ leftTab: 'health', leftOpen: true })} className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-1 text-xs text-red-700 hover:bg-red-100">
        <CircleAlert className="size-3.5" /> {errors || 1} error{errors === 1 ? '' : 's'}
      </button>
    );
  else if (hasPdf && !revision)
    // references and image list still loading: no verdict yet
    pill = (
      <span className="flex items-center gap-1 px-2 py-1 text-xs text-neutral-500">
        <FileText className="size-3.5" /> Checking PDF…
      </span>
    );
  else if (hasPdf)
    pill = (
      <button onClick={() => useUI.getState().set({ leftTab: 'health', leftOpen: true })} className={cx('flex items-center gap-1 rounded-full px-2 py-1 text-xs', current ? 'text-emerald-700' : 'text-amber-700')}>
        {warnings ? <AlertTriangle className="size-3.5" /> : <FileText className="size-3.5" />}
        {current ? 'PDF up to date' : 'PDF outdated'}
      </button>
    );
  return (
    <div className="ml-1 flex items-center gap-2">
      {pill}
      <Tip label="Typeset the real poster with LaTeX" shortcut="Ctrl+Enter">
        <Button variant={current && !running ? 'secondary' : 'primary'} onClick={() => compileNow('draft')} disabled={running}>
          <RefreshCw className={cx('size-3.5', running && 'animate-spin')} /> Build PDF
        </Button>
      </Tip>
    </div>
  );
}

function StandaloneExportButton() {
  const [exporting, setExporting] = useState(false);
  return (
    <Tip label="Export full standalone ZIP: editor, poster, assets and startup instructions">
      <Button
        className="ml-1 shrink-0"
        aria-label="Export full standalone ZIP"
        disabled={exporting}
        aria-busy={exporting}
        onClick={async () => {
          setExporting(true);
          try {
            await downloadStandalone();
          } finally {
            setExporting(false);
          }
        }}
      >
        {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <Archive className="size-3.5" />}
        {exporting ? 'Exporting…' : 'Export ZIP'}
      </Button>
    </Tip>
  );
}

function DownloadMenu() {
  const slug = useDoc((s) => s.slug)!;
  return (
    <DropdownMenu.Root modal={false}>
      <Tip label="Download / export">
        <DropdownMenu.Trigger asChild>
          <Button variant="secondary" className="ml-1 px-2" aria-label="Download">
            <Download className="size-4" />
            <ChevronDown className="size-3" />
          </Button>
        </DropdownMenu.Trigger>
      </Tip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className="z-50 w-72 rounded-lg border border-neutral-200 bg-white p-1 shadow-xl">
          <Item onSelect={() => void downloadStandalone()}>
            <span>
              <span className="block font-medium">Export full standalone ZIP</span>
              <span className="block text-xs text-neutral-500">Continue editing on Windows, Linux or macOS; includes startup scripts</span>
            </span>
          </Item>
          <Sep />
          <Item onSelect={() => downloadFinal()}>
            <span>
              <span className="block font-medium">Print PDF</span>
              <span className="block text-xs text-neutral-500">Full-resolution images, for the print shop</span>
            </span>
          </Item>
          <Item onSelect={() => downloadFinal(1.6)}>
            <span>
              <span className="block font-medium">Print PDF with white margin</span>
              <span className="block text-xs text-neutral-500">Print PDF with 1.6 cm of white around it</span>
            </span>
          </Item>
          <Item onSelect={() => void downloadFinalPng(150)}>
            <span>
              <span className="block font-medium">High-resolution PNG (150 dpi)</span>
              <span className="block text-xs text-neutral-500">Raster image for slides, web or virtual portals</span>
            </span>
          </Item>
          <Item onSelect={() => useDialogs.getState().set({ exportOptions: true })}>
            <span>
              <span className="block font-medium">Custom margin PDF / PNG DPI…</span>
              <span className="block text-xs text-neutral-500">Choose any print border size or PNG resolution</span>
            </span>
          </Item>
          <Item onSelect={() => void downloadFile(urls.pdf(slug, 'draft', Date.now(), true), `${slug}-draft.pdf`)}>
            <span>
              <span className="block font-medium">Preview PDF</span>
              <span className="block text-xs text-neutral-500">Smaller file with downscaled images</span>
            </span>
          </Item>
          <Sep />
          <Item onSelect={() => void downloadFile(urls.zip(slug), `${slug}-latex.zip`, true)}>
            <span>
              <span className="block font-medium">LaTeX project (.zip)</span>
              <span className="block text-xs text-neutral-500">Compiles on its own in TeXstudio or Overleaf</span>
            </span>
          </Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
