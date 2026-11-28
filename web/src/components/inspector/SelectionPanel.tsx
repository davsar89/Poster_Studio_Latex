import { useRef } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowLeftRight, Copy, MousePointerClick, Pencil, Plus, Replace, Trash2, Ungroup } from 'lucide-react';
import { SIZES, SIZE_LABEL, findById, hasCaption, newId, normalizeRatios, matchedRatios, type Block, type Element, type Poster, type SizeName } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { useDialogs } from '../../store/dialogs';
import { deleteById, duplicateById, replaceAssetFile, setBlockProp, setElementProp, TYPE_LABEL } from '../../lib/actions';
import { editInPlace, startEditing } from '../canvas/ElementView';
import { renderMath, katexMacros, PX_PER_CM } from '../../lib/poster';
import { urls } from '../../api';
import { Button, Field, NumberInput, Section, Segmented, SliderField, Switch, TextInput, cx } from '../ui/primitives';
import { RawEditor } from './RawEditor';

const apply = (label: string, fn: (p: Poster) => void, group?: string) => useDoc.getState().apply(label, fn, group ? { group } : undefined);

export function SelectionPanel() {
  const poster = useDoc((s) => s.poster)!;
  const sel = useUI((s) => s.selectedId);
  const f = sel ? findById(poster, sel) : null;

  if (!f)
    return (
      <div className="flex flex-col items-center px-6 py-14 text-center">
        <MousePointerClick className="mb-3 size-8 text-neutral-300" />
        <div className="text-sm font-medium text-neutral-700">Nothing selected</div>
        <p className="mt-1 text-xs leading-relaxed text-neutral-500">
          Click any section, text or image on the poster to change it. Double-click text to edit it. Click the title to edit authors.
        </p>
      </div>
    );

  if (f.kind === 'column') return <ColumnPanel poster={poster} id={f.column.id} index={f.index} />;
  if (f.kind === 'block') return <BlockPanel block={f.block} />;
  return <ElementPanel el={f.element} inSplit={f.container.kind === 'splitcol'} />;
}

function Header({ title, id, editable }: { title: string; id: string; editable?: () => void }) {
  return (
    <div className="flex items-center gap-1 border-b border-neutral-200 px-3 py-2.5">
      <div className="flex-1 text-sm font-semibold text-neutral-800">{title}</div>
      {editable && (
        <Button size="sm" variant="primary" onClick={editable}>
          <Pencil className="size-3" /> Edit
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => duplicateById(id)} aria-label="Duplicate" title="Duplicate (Ctrl+D)">
        <Copy className="size-3.5" />
      </Button>
      <Button size="sm" variant="ghost" onClick={() => deleteById(id)} aria-label="Delete" title="Delete (Del)" className="hover:bg-red-50 hover:text-red-600">
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}

function ColumnPanel({ poster, id, index }: { poster: Poster; id: string; index: number }) {
  const total = poster.columns.reduce((a, c) => a + c.width, 0) || 1;
  const col = poster.columns[index];
  return (
    <div>
      <Header title={`Column ${index + 1}`} id={id} />
      <div className="space-y-3 p-3">
        <SliderField
          label="Width"
          value={Math.round((col.width / total) * 1000) / 10}
          min={10}
          max={80}
          step={0.5}
          suffix="%"
          onChange={(v) =>
            apply(
              'Column width',
              (p) => {
                // keep the total constant: take/give space from the other columns proportionally
                const others = p.columns.filter((c) => c.id !== id);
                const tot = p.columns.reduce((a, c) => a + c.width, 0);
                const target = (v / 100) * tot;
                const rest = others.reduce((a, c) => a + c.width, 0);
                others.forEach((c) => (c.width = (c.width / rest) * (tot - target)));
                p.columns.find((c) => c.id === id)!.width = target;
              },
              `colw:${id}`,
            )
          }
        />
        <Button
          variant="secondary"
          className="w-full"
          onClick={() =>
            apply('Equal column widths', (p) => {
              const w = 1 / p.columns.length;
              p.columns.forEach((c) => (c.width = w));
            })
          }
        >
          <ArrowLeftRight className="size-3.5" /> Make all columns equal
        </Button>
      </div>
    </div>
  );
}

function BlockPanel({ block }: { block: Block }) {
  return (
    <div>
      <Header title="Section" id={block.id} />
      <div className="space-y-3 p-3">
        <Field label="Title">
          <TextInput value={block.title} onCommit={(title) => apply('Rename section', (p) => setBlockProp(p, block.id, { title }))} />
        </Field>
        <Field label="Style">
          <Segmented
            value={block.variant}
            onChange={(variant) => apply('Section style', (p) => setBlockProp(p, block.id, { variant }))}
            options={[
              { value: 'default', label: 'Standard' },
              { value: 'highlight', label: 'Highlight', title: 'Tinted background, for key results' },
              { value: 'alert', label: 'Alert' },
              { value: 'plain', label: 'No box' },
            ]}
          />
        </Field>
        <Switch checked={!!block.hidden} onChange={(hidden) => apply(hidden ? 'Hide section' : 'Show section', (p) => setBlockProp(p, block.id, { hidden }))} label="Hidden" hint="Keep it in the outline but leave it out of the poster" />
        <Button variant="secondary" className="w-full" onClick={() => useUI.getState().focus(block.id)}>
          Zoom to this section
        </Button>
      </div>
    </div>
  );
}

function SizeSelect({ el }: { el: Element }) {
  return (
    <Field label="Text size" hint="Default follows the theme's body size">
      <select
        className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-[0.8125rem]"
        value={el.size ?? ''}
        onChange={(e) => apply('Text size', (p) => setElementProp(p, el.id, { size: (e.target.value || undefined) as SizeName | undefined }))}
      >
        <option value="">Default</option>
        {SIZES.map((s) => (
          <option key={s} value={s}>
            {SIZE_LABEL[s]}
          </option>
        ))}
      </select>
    </Field>
  );
}

function ElementPanel({ el, inSplit }: { el: Element; inSplit: boolean }) {
  const editable = ['text', 'equation', 'image'].includes(el.type) ? () => startEditing(el) : undefined;
  return (
    <div>
      <Header title={TYPE_LABEL[el.type]} id={el.id} editable={editable} />
      <div className="space-y-3 p-3">
        {el.type === 'text' && <SizeSelect el={el} />}
        {el.type === 'equation' && <EquationProps el={el} />}
        {el.type === 'image' && <ImageProps el={el} inSplit={inSplit} />}
        {el.type === 'split' && <SplitProps el={el} />}
        {el.type === 'flow' && (
          <>
            <Field label="Number of columns">
              <Segmented
                value={String(el.count)}
                onChange={(v) => apply('Columns in flow', (p) => setElementProp(p, el.id, { count: +v } as any))}
                options={['2', '3', '4'].map((v) => ({ value: v, label: v }))}
              />
            </Field>
            <p className="text-[0.6875rem] text-neutral-500">Text flows down the first column and continues in the next, like a newspaper. For a figure beside text, “Side by side” gives more control.</p>
          </>
        )}
        {el.type === 'spacer' && (
          <SliderField label="Height" value={el.height} min={-3} max={10} step={0.1} suffix="em" onChange={(height) => apply('Spacer height', (p) => setElementProp(p, el.id, { height } as any), `sp:${el.id}`)} hint="Negative values pull the next item up (use sparingly)." />
        )}
        {el.type === 'references' && <SizeSelect el={el} />}
        {el.type === 'raw' && (
          <>
            <Field label="Label (only shown in the editor)">
              <TextInput value={el.note ?? ''} placeholder="e.g. Results table" onCommit={(note) => apply('Rename', (p) => setElementProp(p, el.id, { note } as any))} />
            </Field>
            <Field label="LaTeX code">
              <RawEditor value={el.latex} onChange={(latex) => apply('Edit LaTeX', (p) => setElementProp(p, el.id, { latex } as any), `raw:${el.id}`)} height="20rem" />
            </Field>
            <p className="text-[0.6875rem] text-neutral-500">Shown as a placeholder in the layout preview; build the PDF to see it.</p>
          </>
        )}
      </div>
      <Section title="Spacing & visibility" defaultOpen={false}>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Extra space above">
            <NumberInput value={el.spaceBefore ?? 0} step={0.1} min={-5} max={10} suffix="em" onCommit={(v) => apply('Spacing', (p) => setElementProp(p, el.id, { spaceBefore: v || undefined }))} />
          </Field>
          <Field label="Extra space below">
            <NumberInput value={el.spaceAfter ?? 0} step={0.1} min={-5} max={10} suffix="em" onCommit={(v) => apply('Spacing', (p) => setElementProp(p, el.id, { spaceAfter: v || undefined }))} />
          </Field>
        </div>
        <p className="text-[0.6875rem] text-neutral-500">Normally leave these at 0: spacing comes from the theme so the poster stays consistent.</p>
        <Switch checked={!!el.hidden} onChange={(hidden) => apply(hidden ? 'Hide' : 'Show', (p) => setElementProp(p, el.id, { hidden }))} label="Hidden" hint="Leave out of the poster without deleting" />
      </Section>
    </div>
  );
}

function EquationProps({ el }: { el: Extract<Element, { type: 'equation' }> }) {
  const macros = useDoc((s) => s.poster!.latex.macros);
  return (
    <>
      <button
        className="w-full overflow-x-auto rounded-md border border-neutral-200 bg-neutral-50 p-3 hover:border-accent-400"
        onClick={() => startEditing(el)}
        title="Click to edit"
        dangerouslySetInnerHTML={{ __html: renderMath(el.latex, true, katexMacros(macros), macros) }}
      />
      <Switch checked={el.numbered} onChange={(numbered) => apply('Equation numbering', (p) => setElementProp(p, el.id, { numbered } as any))} label="Numbered" hint="Shows (1), (2)… at the right" />
      <SizeSelect el={el} />
    </>
  );
}

function ImageProps({ el, inSplit }: { el: Extract<Element, { type: 'image' }>; inSplit: boolean }) {
  const slug = useDoc((s) => s.slug)!;
  const asset = useUI((s) => s.assets.find((a) => a.name === el.asset));
  const v = useUI((s) => s.assetsVersion);
  const updateFileRef = useRef<HTMLInputElement>(null);
  const node = document.querySelector<HTMLElement>(`[data-img-for="${el.id}"]`);
  const cm = node ? node.offsetWidth / PX_PER_CM : 0;
  const dpi = asset?.kind === 'raster' && cm ? Math.round(asset.width / (cm / 2.54)) : null;
  const pick = () => useDialogs.getState().set({ asset: { current: el.asset, onPick: (a) => apply('Change image', (p) => setElementProp(p, el.id, { asset: a })) } });
  return (
    <>
      <button onClick={pick} className="group relative block w-full overflow-hidden rounded-md border border-neutral-200 bg-[repeating-conic-gradient(#f5f5f5_0_25%,#fff_0_50%)] [background-size:12px_12px] hover:border-accent-400">
        {el.asset ? <img src={urls.preview(slug, el.asset, v)} alt="" className="mx-auto max-h-40 object-contain" /> : <div className="py-8 text-xs text-neutral-500">Choose an image…</div>}
        <span className="absolute right-1 bottom-1 rounded bg-white/90 px-1.5 py-0.5 text-[0.6875rem] text-neutral-700 opacity-0 shadow group-hover:opacity-100">Change…</span>
      </button>
      {el.asset && (
        <div className="space-y-1">
          <div className="flex justify-between text-[0.6875rem] text-neutral-500">
            <span className="truncate">{el.asset}</span>
            <span className={cx('flex-none', dpi !== null && dpi < 150 && 'font-medium text-amber-700')}>
              {cm ? `${cm.toFixed(1)} cm wide` : ''}
              {dpi !== null ? ` · ${dpi} dpi` : asset?.kind === 'vector' ? ' · vector' : ''}
            </span>
          </div>
          <Button size="sm" variant="secondary" className="w-full" onClick={() => updateFileRef.current?.click()}>
            <Replace className="size-3.5" /> Update image file in place…
          </Button>
          <input
            ref={updateFileRef}
            type="file"
            accept=".png,.jpg,.jpeg,.pdf,.eps,.svg,.gif,.webp,.tif,.tiff"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void replaceAssetFile(el.asset, f);
              e.target.value = '';
            }}
          />
        </div>
      )}
      <SliderField
        label="Width"
        value={el.widthPct}
        min={10}
        max={150}
        step={1}
        suffix="%"
        onChange={(widthPct) => apply('Resize image', (p) => setElementProp(p, el.id, { widthPct }), `w:${el.id}`)}
        hint={inSplit ? 'Inside a side-by-side group; use the group’s column sizes for the big picture.' : 'Of the section width. Over 100% bleeds into the margins.'}
      />
      <Field label="Alignment">
        <Segmented
          value={el.align}
          onChange={(align) => apply('Align image', (p) => setElementProp(p, el.id, { align }))}
          options={[
            { value: 'left', label: <AlignLeft className="size-3.5" />, title: 'Left' },
            { value: 'center', label: <AlignCenter className="size-3.5" />, title: 'Centre' },
            { value: 'right', label: <AlignRight className="size-3.5" />, title: 'Right' },
          ]}
        />
      </Field>
      {/* not a Field: its <label> would click the first button */}
      <div className="space-y-1">
        <span className="block text-xs font-medium text-neutral-600">Caption (optional)</span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => editInPlace(el.id)}>
            <Pencil className="size-3.5" /> {hasCaption(el.caption) ? 'Edit caption' : 'Add caption'}
          </Button>
          {hasCaption(el.caption) && (
            <Button size="sm" variant="ghost" onClick={() => apply('Remove caption', (p) => setElementProp(p, el.id, { caption: undefined }))}>
              <Trash2 className="size-3.5" /> Remove
            </Button>
          )}
        </div>
        <span className="block text-[0.6875rem] leading-snug text-neutral-500">Edited on the poster, with bold, italic and math as in text. Double-click a caption to edit it.</span>
      </div>
      <Switch checked={el.flexible} onChange={(flexible) => apply('Flexible image', (p) => setElementProp(p, el.id, { flexible }))} label="Flexible size" hint="Auto-fit may resize it by ±15 % to fill gaps or remove overflow" />
    </>
  );
}

function SplitProps({ el }: { el: Extract<Element, { type: 'split' }> }) {
  const assets = useUI((s) => s.assets);
  const dims = Object.fromEntries(assets.map((a) => [a.name, { width: a.width, height: a.height }]));
  const matched = matchedRatios(el, dims);
  const ratios = matched ?? normalizeRatios(el.columns.map((c) => c.ratio));
  const setRatio = (i: number, pct: number) =>
    apply(
      'Column sizes',
      (p) => {
        const f = findById(p, el.id);
        if (f?.kind !== 'element' || f.element.type !== 'split') return;
        const cols = f.element.columns;
        const cur = normalizeRatios(cols.map((c) => c.ratio));
        const target = Math.max(0.1, Math.min(0.9, pct / 100));
        const rest = 1 - cur[i];
        cols.forEach((c, j) => (c.ratio = j === i ? target : rest > 0 ? (cur[j] / rest) * (1 - target) : (1 - target) / (cols.length - 1)));
      },
      `ratio:${el.id}:${i}`,
    );
  return (
    <>
      <Field label="Columns">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-xs text-neutral-700">{el.columns.length} side by side</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apply('Add column to group', (p) => {
                const f = findById(p, el.id);
                if (f?.kind === 'element' && f.element.type === 'split') {
                  const n = f.element.columns.length;
                  f.element.columns.forEach((c) => (c.ratio *= n / (n + 1)));
                  f.element.columns.push({ id: newId('c'), ratio: 1 / (n + 1), content: [] });
                }
              })
            }
          >
            <Plus className="size-3" /> Add
          </Button>
        </div>
      </Field>
      {matched ? (
        <p className="rounded-md bg-accent-50 px-2.5 py-2 text-[0.6875rem] text-accent-900">Images share the same height: column sizes follow their shapes automatically.</p>
      ) : (
        el.columns.map((c, i) => <SliderField key={c.id} label={`Column ${i + 1}`} value={Math.round(ratios[i] * 100)} min={10} max={90} step={1} suffix="%" onChange={(v) => setRatio(i, v)} />)
      )}
      <Switch checked={el.matchHeights} onChange={(matchHeights) => apply('Match image heights', (p) => setElementProp(p, el.id, { matchHeights } as any))} label="Match image heights" hint="When each column holds one image, size them so they line up top and bottom (no gaps)" />
      <Field label="Vertical alignment">
        <Segmented
          value={el.valign}
          onChange={(valign) => apply('Vertical alignment', (p) => setElementProp(p, el.id, { valign } as any))}
          options={[
            { value: 'top', label: 'Top' },
            { value: 'center', label: 'Centre' },
          ]}
        />
      </Field>
      <Button
        variant="secondary"
        className="w-full"
        onClick={() =>
          apply('Ungroup', (p) => {
            const f = findById(p, el.id);
            if (f?.kind === 'element' && f.element.type === 'split') f.container.content.splice(f.index, 1, ...f.element.columns.flatMap((c) => c.content));
          })
        }
      >
        <Ungroup className="size-3.5" /> Ungroup (stack vertically)
      </Button>
    </>
  );
}
