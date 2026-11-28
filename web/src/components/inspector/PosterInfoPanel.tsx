import { ArrowDown, ArrowLeftRight, ArrowUp, ImagePlus, Plus, Star, Trash2, X } from 'lucide-react';
import { newId, type HeaderLogo, type Poster } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { useDialogs } from '../../store/dialogs';
import { urls } from '../../api';
import { Button, Field, NumberInput, Section, SliderField, TextInput, cx } from '../ui/primitives';
import { TitleSizeField } from './TitleSizeField';

const apply = (label: string, fn: (p: Poster) => void, group?: string) => useDoc.getState().apply(label, fn, group ? { group } : undefined);

type Side = 'left' | 'right';

/** Logos in the top corners of the poster: a row on each side, any number of logos each. */
function LogosSection() {
  const slug = useDoc((s) => s.slug)!;
  const logos = useDoc((s) => s.poster!.meta.logos);
  const widthCm = useDoc((s) => s.poster!.theme.size.widthCm);
  const v = useUI((s) => s.assetsVersion);
  const add = (side: Side) =>
    useDialogs.getState().set({
      asset: {
        onPick: (asset) =>
          apply('Add logo', (p) => {
            p.meta.logos[side].push({ id: newId('l'), asset, heightCm: Math.round((p.theme.size.widthCm / 36) * 10) / 10 });
          }),
      },
    });
  const patch = (side: Side, id: string, label: string, change: Partial<HeaderLogo>, group?: string) =>
    apply(label, (p) => {
      const l = p.meta.logos[side].find((x) => x.id === id);
      if (l) Object.assign(l, change);
    }, group);
  const move = (side: Side, i: number, dir: -1 | 1) =>
    apply('Reorder logos', (p) => {
      const arr = p.meta.logos[side];
      const j = i + dir;
      if (j >= 0 && j < arr.length) [arr[i], arr[j]] = [arr[j], arr[i]];
    });
  const flip = (side: Side, id: string) =>
    apply('Move logo to the other side', (p) => {
      const from = p.meta.logos[side];
      const i = from.findIndex((x) => x.id === id);
      if (i < 0) return;
      const [l] = from.splice(i, 1);
      p.meta.logos[side === 'left' ? 'right' : 'left'].push(l);
    });
  const list = (side: Side) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-neutral-600">{side === 'left' ? 'Left corner' : 'Right corner'}</span>
        <Button size="sm" variant="secondary" onClick={() => add(side)}>
          <ImagePlus className="size-3.5" /> Add logo
        </Button>
      </div>
      {logos[side].length === 0 && <p className="text-[0.6875rem] text-neutral-500">No logos.</p>}
      {logos[side].map((l, i) => (
        <div key={l.id} className="rounded-md border border-neutral-200 p-1.5">
          <div className="flex items-center gap-1.5">
            <div className="flex size-9 flex-none items-center justify-center overflow-hidden rounded bg-[repeating-conic-gradient(#f5f5f5_0_25%,#fff_0_50%)] [background-size:8px_8px]">
              {l.asset ? <img src={urls.preview(slug, l.asset, v)} alt="" className="max-h-full max-w-full object-contain" /> : null}
            </div>
            <div className="min-w-0 flex-1 truncate text-[0.6875rem] text-neutral-600" title={l.asset}>
              {l.asset || 'No image'}
            </div>
            <button className="rounded p-1 text-neutral-400 hover:bg-neutral-100 disabled:opacity-30" disabled={i === 0} title="Move up the row (towards the corner)" onClick={() => move(side, i, -1)}>
              <ArrowUp className="size-3.5" />
            </button>
            <button className="rounded p-1 text-neutral-400 hover:bg-neutral-100 disabled:opacity-30" disabled={i === logos[side].length - 1} title="Move down the row (towards the title)" onClick={() => move(side, i, 1)}>
              <ArrowDown className="size-3.5" />
            </button>
            <button className="rounded p-1 text-neutral-400 hover:bg-neutral-100" title="Move to the other corner" onClick={() => flip(side, l.id)}>
              <ArrowLeftRight className="size-3.5" />
            </button>
            <button className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600" title="Remove logo" onClick={() => apply('Remove logo', (p) => (p.meta.logos[side] = p.meta.logos[side].filter((x) => x.id !== l.id)))}>
              <Trash2 className="size-3.5" />
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-2 pl-0.5">
            <span className="text-[0.6875rem] text-neutral-500">Height</span>
            <NumberInput className="w-24" value={l.heightCm} min={0.5} max={30} step={0.1} suffix="cm" onCommit={(h) => patch(side, l.id, 'Logo height', { heightCm: h })} />
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <Section title={`Header logos (${logos.left.length + logos.right.length})`}>
      <p className="text-[0.6875rem] leading-snug text-neutral-500">Institution, project or sponsor logos in the top corners (PNG, JPG, SVG, PDF). The title area narrows automatically to make room.</p>
      {list('left')}
      {list('right')}
      <SliderField label="Distance from top" value={logos.topCm} min={0} max={Math.max(3, widthCm / 20)} step={0.05} suffix="cm" onChange={(x) => apply('Logo position', (p) => (p.meta.logos.topCm = x), 'logo-top')} />
      <SliderField label="Distance from sides" value={logos.marginCm} min={0} max={Math.max(5, widthCm / 12)} step={0.05} suffix="cm" onChange={(x) => apply('Logo position', (p) => (p.meta.logos.marginCm = x), 'logo-margin')} />
      <SliderField label="Gap between logos" value={logos.gapCm} min={0} max={5} step={0.05} suffix="cm" onChange={(x) => apply('Logo spacing', (p) => (p.meta.logos.gapCm = x), 'logo-gap')} />
    </Section>
  );
}

export function PosterInfoPanel() {
  const meta = useDoc((s) => s.poster!.meta);
  return (
    <div>
      <Section title="Title">
        <TextInput
          multiline
          rows={3}
          value={meta.title}
          onCommit={(title) => apply('Edit title', (p) => (p.meta.title = title))}
          placeholder="Poster title"
        />
        <p className="text-[0.6875rem] text-neutral-500">Press Enter for a line break. Use $…$ for math.</p>
        <TitleSizeField />
      </Section>

      <Section title={`Authors (${meta.authors.length})`}>
        <div className="space-y-1.5">
          {meta.authors.map((a, i) => (
            <div key={a.id} className="rounded-md border border-neutral-200 p-1.5">
              <div className="flex items-center gap-1">
                <button
                  className={cx('rounded p-1', a.presenting ? 'text-amber-500' : 'text-neutral-300 hover:text-neutral-500')}
                  title={a.presenting ? 'Presenting author (bold)' : 'Mark as presenting author (bold)'}
                  onClick={() => apply('Presenting author', (p) => (p.meta.authors[i].presenting = !a.presenting))}
                >
                  <Star className="size-3.5" fill={a.presenting ? 'currentColor' : 'none'} />
                </button>
                <TextInput value={a.name} className="py-1" onCommit={(name) => apply('Edit author', (p) => (p.meta.authors[i].name = name))} />
                <div className="flex flex-none">
                  <button className="rounded p-1 text-neutral-400 hover:bg-neutral-100 disabled:opacity-30" disabled={i === 0} title="Move up" onClick={() => apply('Reorder authors', (p) => p.meta.authors.splice(i - 1, 0, p.meta.authors.splice(i, 1)[0]))}>
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button
                    className="rounded p-1 text-neutral-400 hover:bg-neutral-100 disabled:opacity-30"
                    disabled={i === meta.authors.length - 1}
                    title="Move down"
                    onClick={() => apply('Reorder authors', (p) => p.meta.authors.splice(i + 1, 0, p.meta.authors.splice(i, 1)[0]))}
                  >
                    <ArrowDown className="size-3.5" />
                  </button>
                  <button className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600" title="Remove author" onClick={() => apply('Remove author', (p) => p.meta.authors.splice(i, 1))}>
                    <X className="size-3.5" />
                  </button>
                </div>
              </div>
              {meta.affiliations.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1 pl-7">
                  {meta.affiliations.map((aff, k) => {
                    const on = a.affiliations.includes(k + 1);
                    return (
                      <button
                        key={k}
                        title={aff}
                        onClick={() =>
                          apply('Author affiliation', (p) => {
                            const set = new Set(p.meta.authors[i].affiliations);
                            if (on) set.delete(k + 1);
                            else set.add(k + 1);
                            p.meta.authors[i].affiliations = [...set].sort((x, y) => x - y);
                          })
                        }
                        className={cx('rounded-full border px-1.5 text-[0.6875rem]', on ? 'border-accent-300 bg-accent-100 text-accent-800' : 'border-neutral-200 text-neutral-400 hover:text-neutral-600')}
                      >
                        {k + 1}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="w-full"
          onClick={() => apply('Add author', (p) => p.meta.authors.push({ id: newId('a'), name: 'New Author', affiliations: p.meta.affiliations.length ? [1] : [], presenting: false }))}
        >
          <Plus className="size-3.5" /> Add author
        </Button>
        <Field label="Text after the author list">
          <TextInput value={meta.authorsSuffix} placeholder="e.g. and the XYZ Collaboration" onCommit={(v) => apply('Edit authors', (p) => (p.meta.authorsSuffix = v))} />
        </Field>
      </Section>

      <Section title={`Affiliations (${meta.affiliations.length})`}>
        {meta.affiliations.map((aff, k) => (
          <div key={k} className="flex items-start gap-1.5">
            <span className="mt-1.5 w-4 flex-none text-right text-xs font-medium text-neutral-500">{k + 1}</span>
            <TextInput multiline rows={2} value={aff} onCommit={(v) => apply('Edit affiliation', (p) => (p.meta.affiliations[k] = v))} />
            <button
              className="mt-1 rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600"
              title="Remove affiliation"
              onClick={() =>
                apply('Remove affiliation', (p) => {
                  p.meta.affiliations.splice(k, 1);
                  // renumber authors' affiliation indices
                  p.meta.authors.forEach((a) => (a.affiliations = a.affiliations.filter((n) => n !== k + 1).map((n) => (n > k + 1 ? n - 1 : n))));
                })
              }
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        <Button size="sm" variant="secondary" className="w-full" onClick={() => apply('Add affiliation', (p) => p.meta.affiliations.push('Institution, City, Country'))}>
          <Plus className="size-3.5" /> Add affiliation
        </Button>
      </Section>

      <LogosSection />

      <Section title="Contact & footer">
        <Field label="Contact line" hint="Shown under the affiliations. Leave empty to hide.">
          <TextInput value={meta.contact} onCommit={(v) => apply('Edit contact', (p) => (p.meta.contact = v))} placeholder="Contact: name@university.edu" />
        </Field>
        <Field label="Footer, left" hint="Empty = poster title">
          <TextInput value={meta.footerLeft} onCommit={(v) => apply('Edit footer', (p) => (p.meta.footerLeft = v))} />
        </Field>
        <Field label="Footer, right">
          <TextInput value={meta.footerRight} onCommit={(v) => apply('Edit footer', (p) => (p.meta.footerRight = v))} placeholder="e.g. A. Author et al." />
        </Field>
      </Section>
    </div>
  );
}
