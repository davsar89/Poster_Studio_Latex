import CodeMirror from '@uiw/react-codemirror';
import { StreamLanguage } from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { EditorView } from '@codemirror/view';

const latex = StreamLanguage.define(stex);
const theme = EditorView.theme({
  '&': { fontSize: '0.75rem', border: '1px solid #d4d4d4', borderRadius: '0.375rem' },
  '&.cm-focused': { outline: '2px solid #a78bfa' },
  '.cm-content': { fontFamily: 'var(--font-mono)' },
  '.cm-gutters': { background: '#fafafa', borderRight: '1px solid #e5e5e5' },
});

/** LaTeX code editor with syntax highlighting (raw LaTeX element, macros, preamble). */
export function RawEditor({ value, onChange, height = '14rem' }: { value: string; onChange: (v: string) => void; height?: string }) {
  return (
    <div onKeyDown={(e) => e.stopPropagation()}>
      <CodeMirror value={value} height={height} extensions={[latex, theme, EditorView.lineWrapping]} onChange={onChange} basicSetup={{ foldGutter: false, highlightActiveLine: false }} />
    </div>
  );
}
