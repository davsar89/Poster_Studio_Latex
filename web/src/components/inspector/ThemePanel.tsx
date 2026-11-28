import { FONT_PRESETS, SIZE_LABEL, SIZE_PRESETS, SIZES, THEME_PRESETS, type Poster, type SizeName, type Theme } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { useDialogs } from '../../store/dialogs';
import { contrast, fontSizePt } from '../../lib/poster';
import { urls } from '../../api';
import { Button, ColorField, Field, NumberInput, Section, Segmented, Select, SliderField, Switch, cx } from '../ui/primitives';
import { TitleSizeField } from './TitleSizeField';

const apply = (label: string, fn: (p: Poster) => void, group?: string) => useDoc.getState().apply(label, fn, group ? { group } : undefined);
const setTheme = (label: string, fn: (t: Theme) => void, group?: string) => apply(label, (p) => fn(p.theme), group);

function SizeSel({ value, onChange }: { value: SizeName; onChange: (s: SizeName) => void }) {
  return <Select value={value} onChange={onChange} options={SIZES.map((s) => ({ value: s, label: SIZE_LABEL[s] }))} />;
}

export function ThemePanel() {
  const theme = useDoc((s) => s.poster!.theme);
  const slug = useDoc((s) => s.slug)!;
  const v = useUI((s) => s.assetsVersion);
  const c = theme.colors;
  const presetId = THEME_PRESETS.find((p) => JSON.stringify(p.colors) === JSON.stringify(c))?.id;
  const sizeId = SIZE_PRESETS.find((p) => Math.abs(p.widthCm - theme.size.widthCm) < 0.01 && Math.abs(p.heightCm - theme.size.heightCm) < 0.01)?.id ?? 'custom';
  const bodyPt = fontSizePt(theme, theme.bodySize);
  const titleContrast = contrast(c.blockTitleText, c.secondary);
  const bodyContrast = contrast(c.text, c.blockBody);

  return (
    <div>
      <Section title="Colour scheme">
        <div className="grid grid-cols-3 gap-1.5">
          {THEME_PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => setTheme(`Theme: ${p.name}`, (t) => (t.colors = structuredClone(p.colors)))}
              className={cx('rounded-lg border p-1.5 text-left transition-shadow hover:shadow-sm', presetId === p.id ? 'border-accent-500 ring-2 ring-accent-200' : 'border-neutral-200')}
            >
              <div className="flex h-6 overflow-hidden rounded">
                <span className="flex-1" style={{ background: p.colors.primary }} />
                <span className="flex-1" style={{ background: p.colors.secondary }} />
                <span className="flex-1" style={{ background: p.colors.highlightBody }} />
              </div>
              <div className="mt-1 truncate text-[0.6875rem] text-neutral-700">{p.name}</div>
            </button>
          ))}
        </div>
        <div className="space-y-1.5 pt-1">
          <ColorField label="Title & bullets" value={c.primary} onChange={(x) => setTheme('Colour', (t) => (t.colors.primary = x), 'c-primary')} />
          <ColorField label="Section bars & footer" value={c.secondary} onChange={(x) => setTheme('Colour', (t) => (t.colors.secondary = x), 'c-secondary')} warn={titleContrast < 4.5 ? `contrast ${titleContrast.toFixed(1)}:1` : undefined} />
          <ColorField label="Section title text" value={c.blockTitleText} onChange={(x) => setTheme('Colour', (t) => (t.colors.blockTitleText = x), 'c-btt')} />
          <ColorField label="Section background" value={c.blockBody} onChange={(x) => setTheme('Colour', (t) => (t.colors.blockBody = x), 'c-body')} />
          <ColorField label="Highlight background" value={c.highlightBody} onChange={(x) => setTheme('Colour', (t) => (t.colors.highlightBody = x), 'c-hl')} />
          <ColorField label="Alert bar" value={c.alertTitle} onChange={(x) => setTheme('Colour', (t) => (t.colors.alertTitle = x), 'c-alert')} />
          <ColorField label="Body text" value={c.text} onChange={(x) => setTheme('Colour', (t) => (t.colors.text = x), 'c-text')} warn={bodyContrast < 7 ? `contrast ${bodyContrast.toFixed(1)}:1` : undefined} />
          <ColorField label="Authors" value={c.authors} onChange={(x) => setTheme('Colour', (t) => (t.colors.authors = x), 'c-auth')} />
          <ColorField label="Contact line" value={c.contact} onChange={(x) => setTheme('Colour', (t) => (t.colors.contact = x), 'c-contact')} />
        </div>
      </Section>

      <Section title="Background">
        <Segmented
          value={theme.background.type}
          onChange={(type) => setTheme('Background', (t) => (t.background.type = type))}
          options={[
            { value: 'none', label: 'White' },
            { value: 'solid', label: 'Colour' },
            { value: 'image', label: 'Image' },
          ]}
        />
        {theme.background.type === 'solid' && <ColorField label="Colour" value={theme.background.color} onChange={(x) => setTheme('Background colour', (t) => (t.background.color = x), 'bg-c')} />}
        {theme.background.type === 'image' && (
          <div className="space-y-1.5">
            <button
              className="block w-full overflow-hidden rounded-md border border-neutral-200 hover:border-accent-400"
              onClick={() => useDialogs.getState().set({ asset: { current: theme.background.asset, onPick: (a) => setTheme('Background image', (t) => (t.background.asset = a)) } })}
            >
              {theme.background.asset ? <img src={urls.preview(slug, theme.background.asset, v)} alt="" className="w-full" /> : <div className="py-6 text-xs text-neutral-500">Choose background image…</div>}
            </button>
            <p className="text-[0.6875rem] text-neutral-500">Stretched to the poster width from the top, like the header artwork in the AGU template.</p>
          </div>
        )}
      </Section>

      <Section title="Poster size">
        <Select
          value={sizeId}
          onChange={(id) => {
            const p = SIZE_PRESETS.find((x) => x.id === id);
            if (p) setTheme(`Size: ${p.name}`, (t) => ((t.size.widthCm = p.widthCm), (t.size.heightCm = p.heightCm)));
          }}
          options={[...SIZE_PRESETS.map((p) => ({ value: p.id, label: p.name })), { value: 'custom', label: 'Custom size' }]}
        />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Width">
            <NumberInput value={theme.size.widthCm} min={20} max={300} step={0.1} suffix="cm" onCommit={(x) => setTheme('Poster width', (t) => (t.size.widthCm = x))} />
          </Field>
          <Field label="Height">
            <NumberInput value={theme.size.heightCm} min={20} max={300} step={0.1} suffix="cm" onCommit={(x) => setTheme('Poster height', (t) => (t.size.heightCm = x))} />
          </Field>
        </div>
      </Section>

      <Section title="Text">
        <Field label="Font">
          <Select value={theme.font} onChange={(font) => setTheme('Font', (t) => (t.font = font))} options={FONT_PRESETS.map((f) => ({ value: f.id, label: f.name }))} />
        </Field>
        <SliderField
          label="Text scale"
          value={theme.size.scale}
          min={0.5}
          max={1.6}
          step={0.01}
          suffix="×"
          onChange={(x) => setTheme('Text scale', (t) => (t.size.scale = x), 'scale')}
          hint={`Body text is ${bodyPt.toFixed(1)} pt${bodyPt < 22 ? ', a bit small for reading from 1–2 m' : ''}.`}
        />
        <TitleSizeField />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Body">
            <SizeSel value={theme.bodySize} onChange={(s) => setTheme('Body size', (t) => (t.bodySize = s))} />
          </Field>
          <Field label="Section titles">
            <SizeSel value={theme.blockTitleSize} onChange={(s) => setTheme('Section title size', (t) => (t.blockTitleSize = s))} />
          </Field>
          <Field label="Authors">
            <SizeSel value={theme.authorSize} onChange={(s) => setTheme('Author size', (t) => (t.authorSize = s))} />
          </Field>
          <Field label="Affiliations">
            <SizeSel value={theme.institutionSize} onChange={(s) => setTheme('Affiliation size', (t) => (t.institutionSize = s))} />
          </Field>
        </div>
      </Section>

      <Section title="Layout & spacing">
        <Field label="Column bottoms" hint={theme.columnBottoms === 'distribute' ? 'Leftover space is shared between sections so all columns end on the same line.' : 'Sections stack from the top; free space stays at the bottom.'}>
          <Segmented
            value={theme.columnBottoms}
            onChange={(x) => setTheme('Column bottoms', (t) => (t.columnBottoms = x))}
            options={[
              { value: 'distribute', label: 'Align bottoms' },
              { value: 'natural', label: 'Stack from top' },
            ]}
          />
        </Field>
        <SliderField label="Between sections" value={theme.spacing.blockGap} min={0} max={3} step={0.05} suffix="em" onChange={(x) => setTheme('Spacing', (t) => (t.spacing.blockGap = x), 'sp-block')} />
        <SliderField label="Between items" value={theme.spacing.elementGap} min={0} max={2} step={0.05} suffix="em" onChange={(x) => setTheme('Spacing', (t) => (t.spacing.elementGap = x), 'sp-el')} />
        <SliderField label="Around figures & equations" value={theme.spacing.figureGap} min={0} max={2} step={0.05} suffix="em" onChange={(x) => setTheme('Spacing', (t) => (t.spacing.figureGap = x), 'sp-fig')} />
        <SliderField label="Between paragraphs" value={theme.spacing.paragraphGap} min={0} max={2} step={0.05} suffix="em" onChange={(x) => setTheme('Spacing', (t) => (t.spacing.paragraphGap = x), 'sp-par')} />
        <SliderField label="Between list items" value={theme.spacing.listItemGap} min={0} max={1.5} step={0.05} suffix="em" onChange={(x) => setTheme('Spacing', (t) => (t.spacing.listItemGap = x), 'sp-li')} />
        <SliderField label="First-line indent" value={theme.spacing.paragraphIndent} min={0} max={3} step={0.1} suffix="em" onChange={(x) => setTheme('Indent', (t) => (t.spacing.paragraphIndent = x), 'sp-ind')} />
        <SliderField label="Gap between columns" value={theme.spacing.columnSepCm} min={0.2} max={6} step={0.1} suffix="cm" onChange={(x) => setTheme('Column gap', (t) => (t.spacing.columnSepCm = x), 'sp-col')} />
        <SliderField label="Space above title" value={theme.spacing.headerTopCm} min={0} max={4} step={0.05} suffix="cm" onChange={(x) => setTheme('Title space', (t) => (t.spacing.headerTopCm = x), 'sp-top')} />
        <SliderField label="Space below title" value={theme.spacing.titleGapCm} min={0} max={3} step={0.05} suffix="cm" onChange={(x) => setTheme('Title space', (t) => (t.spacing.titleGapCm = x), 'sp-title')} />
        <SliderField label="Space below header" value={theme.spacing.headerBottomCm} min={0} max={8} step={0.1} suffix="cm" onChange={(x) => setTheme('Header space', (t) => (t.spacing.headerBottomCm = x), 'sp-head')} />
        <SliderField label="Space above contact line" value={theme.spacing.contactGapCm} min={0} max={4} step={0.05} suffix="cm" onChange={(x) => setTheme('Contact line space', (t) => (t.spacing.contactGapCm = x), 'sp-contact')} />
      </Section>

      <Section title="Sections & footer" defaultOpen={false}>
        <Switch checked={theme.block.rounded} onChange={(x) => setTheme('Rounded sections', (t) => (t.block.rounded = x))} label="Rounded corners" />
        <Field label="Section title alignment">
          <Segmented
            value={theme.block.titleAlign}
            onChange={(x) => setTheme('Title alignment', (t) => (t.block.titleAlign = x))}
            options={[
              { value: 'left', label: 'Left' },
              { value: 'center', label: 'Centre' },
            ]}
          />
        </Field>
        <Switch checked={theme.footer.show} onChange={(x) => setTheme('Footer', (t) => (t.footer.show = x))} label="Footer bar" />
        <Switch checked={theme.figureNumbers} onChange={(x) => setTheme('Figure numbers', (t) => (t.figureNumbers = x))} label="Number figures (Figure 1:, Figure 2:, …)" />
      </Section>
      <div className="p-3">
        <Button variant="ghost" size="sm" className="w-full" onClick={() => useUI.getState().set({ rightTab: 'advanced' })}>
          LaTeX macros, preamble & bibliography style →
        </Button>
      </div>
    </div>
  );
}
