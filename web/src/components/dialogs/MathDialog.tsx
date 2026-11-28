import { useEffect, useState } from 'react';
import { MathfieldElement } from 'mathlive';
import { Keyboard } from 'lucide-react';
import { useDialogs } from '../../store/dialogs';
import { useDoc } from '../../store/doc';
import { katexMacros, renderMath } from '../../lib/poster';
import { Button, Modal, Switch, cx, inputCls } from '../ui/primitives';

MathfieldElement.fontsDirectory = '/mathlive-fonts';
MathfieldElement.soundsDirectory = null;

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'math-field': React.DetailedHTMLProps<React.HTMLAttributes<MathfieldElement>, MathfieldElement> & { 'math-virtual-keyboard-policy'?: string };
    }
  }
}

const SNIPPETS: { label: string; latex: string; insert: string }[] = [
  { label: 'Fraction', latex: '\\frac{a}{b}', insert: '\\frac{#@}{#?}' },
  { label: 'Power', latex: 'x^{n}', insert: '#@^{#?}' },
  { label: 'Index', latex: 'x_{i}', insert: '#@_{#?}' },
  { label: 'Root', latex: '\\sqrt{x}', insert: '\\sqrt{#0}' },
  { label: 'Times ten', latex: '\\times10^{n}', insert: '\\times10^{#0}' },
  { label: 'Sum', latex: '\\sum_{i}', insert: '\\sum_{#?}^{#?}' },
  { label: 'Integral', latex: '\\int_a^b', insert: '\\int_{#?}^{#?}' },
  { label: 'Partial', latex: '\\frac{\\partial f}{\\partial x}', insert: '\\frac{\\partial #?}{\\partial #?}' },
  { label: 'Approx', latex: '\\approx', insert: '\\approx' },
  { label: 'Proportional', latex: '\\propto', insert: '\\propto' },
  { label: 'Arrow', latex: '\\Rightarrow', insert: '\\Rightarrow' },
  { label: 'Text', latex: '\\text{abc}', insert: '\\text{#0}' },
];

/** Visual equation editor (MathLive) with a LaTeX source view for power users. */
export function MathDialog() {
  const req = useDialogs((s) => s.math);
  const macrosSrc = useDoc((s) => s.poster?.latex.macros ?? '');
  const [latex, setLatex] = useState('');
  const [numbered, setNumbered] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [mfEl, setMfEl] = useState<MathfieldElement | null>(null);

  useEffect(() => {
    if (!req) return;
    setLatex(req.latex);
    setNumbered(!!req.numbered);
  }, [req]);

  useEffect(() => {
    if (!req || !mfEl) return;
    mfEl.value = req.latex;
    const onInput = () => setLatex(mfEl.value);
    mfEl.addEventListener('input', onInput);
    const t = setTimeout(() => mfEl.focus(), 40);
    return () => {
      clearTimeout(t);
      mfEl.removeEventListener('input', onInput);
    };
  }, [req, mfEl]);

  if (!req) return null;
  const close = () => useDialogs.getState().set({ math: null });
  const save = () => {
    const value = (mfEl?.value ?? latex).trim();
    if (!value) {
      req.onRemove?.();
      close();
      return;
    }
    req.onSave(value, numbered);
    close();
  };
  const macros = katexMacros(macrosSrc);

  return (
    <Modal
      open
      onOpenChange={(o) => !o && close()}
      title={req.title ?? (req.display ? 'Equation' : 'Inline math')}
      description="Type naturally: / makes a fraction, ^ a power, _ an index. Greek letters by name (alpha → α)."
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
              Remove
            </Button>
          )}
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Done
          </Button>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap gap-1">
        {SNIPPETS.map((s) => (
          <button
            key={s.label}
            title={s.label}
            className="flex h-9 min-w-10 items-center justify-center rounded-md border border-neutral-200 px-2 hover:border-accent-400 hover:bg-accent-50"
            onClick={() => {
              if (!mfEl) return;
              mfEl.executeCommand(['insert', s.insert, { focus: true, insertionMode: 'replaceSelection', selectionMode: 'placeholder' }] as any);
              mfEl.focus();
              setLatex(mfEl.value);
            }}
            dangerouslySetInnerHTML={{ __html: renderMath(s.latex, false, {}) }}
          />
        ))}
        <button
          title="On-screen keyboard"
          className="ml-auto flex h-9 items-center gap-1 rounded-md border border-neutral-200 px-2 text-xs hover:bg-neutral-50"
          onClick={() => {
            mfEl?.focus();
            window.mathVirtualKeyboard.visible ? window.mathVirtualKeyboard.hide() : window.mathVirtualKeyboard.show();
          }}
        >
          <Keyboard className="size-4" /> Symbols
        </button>
      </div>
      <math-field ref={setMfEl} math-virtual-keyboard-policy="manual" onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && save()} />
      <div className="mt-3 flex items-center justify-between">
        <button className="text-xs font-medium text-accent-700 hover:underline" onClick={() => setShowSource(!showSource)}>
          {showSource ? 'Hide' : 'Show'} LaTeX code
        </button>
        {req.display && (
          <div className="w-56">
            <Switch checked={numbered} onChange={setNumbered} label="Numbered equation" />
          </div>
        )}
      </div>
      {showSource && (
        <textarea
          className={cx(inputCls, 'mt-2 h-20 font-mono text-xs')}
          value={latex}
          spellCheck={false}
          onChange={(e) => {
            setLatex(e.target.value);
            if (mfEl) mfEl.value = e.target.value;
          }}
        />
      )}
      <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
        <div className="mb-1 text-[0.6875rem] font-medium text-neutral-500 uppercase">Preview</div>
        <div className="overflow-x-auto text-lg" dangerouslySetInnerHTML={{ __html: renderMath(latex, req.display, macros, macrosSrc) }} />
      </div>
    </Modal>
  );
}
