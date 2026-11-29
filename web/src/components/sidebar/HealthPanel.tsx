import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, CircleAlert, Info, Loader2, Wand2 } from 'lucide-react';
import { collectCitations, elementRich, findById, richPlainText, walkElements } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { columnIssues, contentIssues, autoFitColumn, type Issue } from '../../lib/health';
import { compileNow } from '../../lib/session';
import { useBuildFingerprint } from '../../lib/hash';
import { Button, cx } from '../ui/primitives';
import { PanelTitle } from './Sidebar';
import { uniqueBibEntries } from './ReferencesPanel';
import type { Diagnostic } from '../../api';

function useIssues() {
  const poster = useDoc((s) => s.poster)!;
  const health = useUI((s) => s.health);
  const assets = useUI((s) => s.assets);
  const bib = useUI((s) => s.bib);
  const draft = useUI((s) => s.compile.draft);
  const final = useUI((s) => s.compile.final);
  const revision = useBuildFingerprint();
  const compiled = final?.pdfRevision === revision ? final : draft;
  return useMemo(() => {
    const amap = new Map(assets.map((a) => [a.name, a]));
    const { duplicates } = uniqueBibEntries(bib);
    const extra: Issue[] = duplicates.length
      ? [
          {
            id: 'bib-dups',
            severity: 'warning',
            title: `${duplicates.length} duplicate BibTeX key${duplicates.length === 1 ? '' : 's'} in refs.bib`,
            detail: duplicates.join(', '),
          },
        ]
      : [];
    return [...columnIssues(poster, health, compiled), ...contentIssues(poster, amap, new Set(bib.map((b) => b.key))), ...extra];
  }, [poster, health, assets, bib, compiled, revision]);
}

const NO_DIAG: Diagnostic[] = [];

export function useIssueCount() {
  const issues = useIssues();
  const draftDiag = useUI((s) => s.compile.draft?.diagnostics) ?? NO_DIAG;
  const finalDiag = useUI((s) => s.compile.final?.diagnostics) ?? NO_DIAG;
  const diag = draftDiag.length ? draftDiag : finalDiag;
  const errors = issues.filter((i) => i.severity === 'error').length + diag.filter((d) => d.severity === 'error').length;
  const count = errors + issues.filter((i) => i.severity === 'warning').length + diag.filter((d) => d.severity === 'warning').length;
  return { count, errors };
}

function goTo(id?: string) {
  if (!id) return;
  const poster = useDoc.getState().poster!;
  if (!findById(poster, id)) return;
  useUI.getState().set({ view: useUI.getState().view === 'pdf' ? 'split' : useUI.getState().view });
  useUI.getState().focus(id);
}

export function HealthPanel() {
  const poster = useDoc((s) => s.poster)!;
  const health = useUI((s) => s.health);
  const draft = useUI((s) => s.compile.draft);
  const final = useUI((s) => s.compile.final);
  const revision = useBuildFingerprint();
  const issues = useIssues();
  const activeStatus =
    final?.state === 'failed' && draft?.state !== 'failed'
      ? final
      : final?.pdfRevision === revision && draft?.pdfRevision !== revision
        ? final
        : draft ?? final;
  const diags = activeStatus?.diagnostics ?? [];
  const running = draft?.state === 'running' || draft?.state === 'queued' || final?.state === 'running' || final?.state === 'queued';
  const runningStep = draft?.state === 'running' || draft?.state === 'queued' ? draft.step : final?.step;
  const pdfCurrent = draft?.pdfRevision === revision || final?.pdfRevision === revision;
  const pdfSource = final?.pdfRevision === revision ? final : draft;

  const stats = useMemo(() => {
    let words = 0;
    let blocks = 0;
    let figures = 0;
    const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
    words += countWords(poster.meta.title);
    for (const col of poster.columns) {
      for (const b of col.blocks) {
        if (b.hidden) continue;
        blocks++;
        words += countWords(b.title);
      }
    }
    walkElements(poster, (el, _c, _i, b) => {
      if (b.hidden || el.hidden) return;
      if (el.type === 'image' && el.asset) figures++;
      const rich = elementRich(el);
      if (rich) words += countWords(richPlainText(rich));
    });
    return { words, blocks, figures, citations: collectCitations(poster).length };
  }, [poster]);

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-auto p-2">
      <PanelTitle title="Layout & errors" hint="Live checks of the layout preview; after a PDF build, LaTeX's exact measurements are used." />

      <div className="mb-3 rounded-lg border border-neutral-200 p-2.5">
        <div className="mb-2 flex items-center justify-between text-xs font-medium text-neutral-700">
          Column fill
          <span className="text-[0.6875rem] font-normal text-neutral-500">{pdfCurrent ? 'from PDF' : 'preview estimate'}</span>
        </div>
        <div className="flex h-24 items-end gap-2">
          {poster.columns.map((c, i) => {
            const h = health.find((x) => x.id === c.id);
            const pdf = pdfCurrent ? pdfSource?.columns.find((x) => x.column === i + 1) : undefined;
            const ratio = pdf ? pdf.naturalPt / pdf.availablePt : h ? h.naturalCm / h.availableCm : 0;
            const over = ratio > 1.003;
            const gap = ratio < 0.95;
            return (
              <button key={c.id} className="group flex h-full flex-1 flex-col items-center gap-1" onClick={() => goTo(c.id)} title={`Column ${i + 1}: ${(ratio * 100).toFixed(0)}% full`}>
                <div className="relative w-full flex-1 overflow-hidden rounded-md border border-neutral-200 bg-neutral-50">
                  <div className={cx('absolute inset-x-0 bottom-0 transition-all', over ? 'bg-red-400' : gap ? 'bg-amber-300' : 'bg-emerald-400')} style={{ height: `${Math.min(100, ratio * 100)}%` }} />
                  {over && <div className="absolute inset-x-0 top-0 h-1 bg-red-600" />}
                </div>
                <span className={cx('text-[0.6875rem] tabular-nums', over ? 'font-semibold text-red-700' : 'text-neutral-600')}>{Math.round(ratio * 100)}%</span>
              </button>
            );
          })}
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="mt-2 w-full"
          onClick={() => {
            for (const c of poster.columns) {
              const h = useUI.getState().health.find((x) => x.id === c.id);
              if (h && Math.abs(h.naturalCm - h.availableCm) > 0.3) autoFitColumn(c.id, h.availableCm - h.naturalCm);
            }
          }}
        >
          <Wand2 className="size-3.5" /> Auto-fit images in all columns
        </Button>
        <p className="mt-1.5 text-[0.6875rem] leading-snug text-neutral-500">Resizes images marked “flexible” by up to ±15 % so columns end at the bottom of the poster. Text size is never changed.</p>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50/70 p-2 text-[0.6875rem] text-neutral-600">
        <div>
          <span className="font-semibold text-neutral-800">{stats.words}</span> words
        </div>
        <div>
          <span className="font-semibold text-neutral-800">{stats.blocks}</span> sections
        </div>
        <div>
          <span className="font-semibold text-neutral-800">{stats.figures}</span> figures · <span className="font-semibold text-neutral-800">{stats.citations}</span> cites
        </div>
        <div>
          {(poster.theme.size.widthCm / 2.54).toFixed(1)}×{(poster.theme.size.heightCm / 2.54).toFixed(1)} in
        </div>
      </div>

      {(diags.length > 0 || running) && (
        <Group title={activeStatus?.mode === 'final' ? 'LaTeX (Print PDF)' : 'LaTeX'} count={diags.length}>
          {running && (
            <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-accent-700">
              <Loader2 className="size-3.5 animate-spin" /> {runningStep}
            </div>
          )}
          {diags.map((d, i) => (
            <DiagRow key={i} d={d} />
          ))}
        </Group>
      )}

      <Group title="Layout & content" count={issues.length}>
        {issues.map((i) => (
          <IssueRow key={i.id} issue={i} />
        ))}
        {!issues.length && (
          <div className="flex items-center gap-2 rounded-md bg-emerald-50 px-2.5 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="size-4" /> No layout problems found.
          </div>
        )}
      </Group>

      {!pdfCurrent && (
        <Button className="mt-2 w-full" variant="primary" onClick={() => compileNow('draft')} disabled={running}>
          Check with LaTeX (build PDF)
        </Button>
      )}
    </div>
  );
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="mb-1 flex items-center gap-1.5 px-1 text-[0.6875rem] font-semibold tracking-wide text-neutral-500 uppercase">
        {title}
        {count > 0 && <span className="rounded-full bg-neutral-200 px-1.5 text-[0.625rem] text-neutral-700">{count}</span>}
      </div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

const SEV_ICON = { error: CircleAlert, warning: AlertTriangle, info: Info };
const SEV_CLS = { error: 'text-red-600', warning: 'text-amber-600', info: 'text-sky-600' };

function IssueRow({ issue }: { issue: Issue }) {
  const Icon = SEV_ICON[issue.severity];
  return (
    <div className="rounded-md border border-neutral-200 px-2.5 py-2">
      <button className="flex w-full items-start gap-2 text-left" onClick={() => goTo(issue.targetId)}>
        <Icon className={cx('mt-0.5 size-3.5 flex-none', SEV_CLS[issue.severity])} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-neutral-800">{issue.title}</span>
          {issue.detail && <span className="block text-[0.6875rem] leading-snug text-neutral-500">{issue.detail}</span>}
        </span>
      </button>
      {issue.fixes && issue.fixes.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1 pl-5">
          {issue.fixes.map((f) => (
            <Button key={f.label} size="sm" variant="secondary" onClick={f.run} className="max-w-full">
              <Wand2 className="size-3 flex-none" /> {f.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function DiagRow({ d }: { d: Diagnostic }) {
  const [open, setOpen] = useState(false);
  const Icon = SEV_ICON[d.severity];
  return (
    <div className="rounded-md border border-neutral-200 px-2.5 py-2">
      <div className="flex items-start gap-2">
        <Icon className={cx('mt-0.5 size-3.5 flex-none', SEV_CLS[d.severity])} />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-neutral-800">{d.message}</div>
          <div className="mt-1 flex gap-2">
            {d.targetId && (d.targetKind === 'element' || d.targetKind === 'block') && (
              <button className="text-[0.6875rem] font-medium text-accent-700 hover:underline" onClick={() => goTo(d.targetId)}>
                Show in poster
              </button>
            )}
            {d.targetId && d.targetKind === 'preamble' && (
              <button className="text-[0.6875rem] font-medium text-accent-700 hover:underline" onClick={() => useUI.getState().set({ rightTab: 'advanced' })}>
                Open macros & preamble
              </button>
            )}
            <button className="flex items-center text-[0.6875rem] text-neutral-500 hover:text-neutral-800" onClick={() => setOpen(!open)}>
              <ChevronRight className={cx('size-3 transition-transform', open && 'rotate-90')} /> LaTeX log
            </button>
          </div>
          {open && <pre className="mt-1 max-h-48 overflow-auto rounded bg-neutral-900 p-2 text-[0.6562rem] leading-snug whitespace-pre-wrap text-neutral-100">{d.detail}</pre>}
        </div>
      </div>
    </div>
  );
}
