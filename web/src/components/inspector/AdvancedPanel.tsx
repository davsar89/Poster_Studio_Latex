import { ShieldAlert } from 'lucide-react';
import type { Poster } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useDialogs } from '../../store/dialogs';
import { Button, Field, Section, Select, Switch, TextInput } from '../ui/primitives';
import { RawEditor } from './RawEditor';

const apply = (label: string, fn: (p: Poster) => void, group?: string) => useDoc.getState().apply(label, fn, group ? { group } : undefined);

export function AdvancedPanel() {
  const latex = useDoc((s) => s.poster!.latex);
  return (
    <div>
      {!latex.trusted && (
        <div className="m-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
          <ShieldAlert className="size-4 flex-none" />
          <div>
            <div className="font-semibold">Imported LaTeX is not compiled yet</div>
            <p className="mt-0.5 leading-snug">This poster was imported. Review the macros, preamble and raw LaTeX parts, then allow them to be compiled.</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => apply('Trust imported LaTeX', (p) => (p.latex.trusted = true))}>
              I trust this LaTeX, compile it
            </Button>
          </div>
        </div>
      )}
      <Section title="Custom macros">
        <p className="text-[0.6875rem] leading-snug text-neutral-500">\newcommand definitions usable in math and raw LaTeX. Simple ones also work in the live preview.</p>
        <RawEditor value={latex.macros} onChange={(v) => apply('Edit macros', (p) => (p.latex.macros = v), 'macros')} height="10rem" />
      </Section>
      <Section title="Extra preamble" defaultOpen={!!latex.extraPreamble}>
        <p className="text-[0.6875rem] leading-snug text-neutral-500">Extra \usepackage lines and settings, inserted before \begin{'{document}'}.</p>
        <RawEditor value={latex.extraPreamble} onChange={(v) => apply('Edit preamble', (p) => (p.latex.extraPreamble = v), 'preamble')} height="10rem" />
      </Section>
      <Section title="Bibliography">
        <Field label="Citation style">
          <Select
            value={latex.citeCommand}
            onChange={(v) => apply('Citation style', (p) => (p.latex.citeCommand = v))}
            options={[
              { value: 'citep', label: '[Author, 2024]  (\\citep)' },
              { value: 'citet', label: 'Author [2024]  (\\citet)' },
              { value: 'cite', label: '\\cite (style default)' },
            ]}
          />
        </Field>
        <Field label="BibTeX style (.bst)" hint="abbrvnat_poster is a compact author–year style. Others: plainnat, unsrtnat, apalike.">
          <TextInput value={latex.bibStyle} onCommit={(v) => apply('Bibliography style', (p) => (p.latex.bibStyle = v.trim() || 'plainnat'))} />
        </Field>
      </Section>
      <Section title="Safety">
        <Switch checked={latex.trusted} onChange={(v) => apply(v ? 'Trust LaTeX' : 'Distrust LaTeX', (p) => (p.latex.trusted = v))} label="Compile raw LaTeX" hint="Turn off to skip raw LaTeX parts (e.g. for posters from others). Compiles never run shell commands." />
      </Section>
      <div className="p-3">
        <Button variant="secondary" className="w-full" onClick={() => useDialogs.getState().set({ texSource: true })}>
          View generated LaTeX
        </Button>
      </div>
    </div>
  );
}
