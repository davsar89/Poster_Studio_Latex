/** TipTap schema matching the poster rich-text model (see shared/src/schema.ts). */
import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import { renderMath } from '../../lib/poster';
import { usePosterCtx } from './context';
import { citationText } from './RichStatic';
import { useDialogs } from '../../store/dialogs';
import { useUI } from '../../store/ui';
import { urls } from '../../api';

const SizeMark = Mark.create({
  name: 'size',
  addAttributes() {
    return { size: { default: 'normal' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-size]', getAttrs: (el) => ({ size: (el as HTMLElement).dataset.size }) }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', { 'data-size': HTMLAttributes.size, style: `font-size: var(--fs-${HTMLAttributes.size})` }, 0];
  },
});

const Superscript = Mark.create({
  name: 'superscript',
  excludes: 'subscript',
  parseHTML: () => [{ tag: 'sup' }],
  renderHTML: () => ['sup', 0],
});
const Subscript = Mark.create({
  name: 'subscript',
  excludes: 'superscript',
  parseHTML: () => [{ tag: 'sub' }],
  renderHTML: () => ['sub', 0],
});

// ---------- node views
function InlineMathView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const ctx = usePosterCtx();
  const open = () =>
    useDialogs.getState().set({
      math: { latex: node.attrs.latex, display: false, onSave: (latex) => updateAttributes({ latex }), onRemove: deleteNode },
    });
  return (
    <NodeViewWrapper
      as="span"
      className="ps-imath"
      data-selected={selected}
      onDoubleClick={open}
      onClick={open}
      dangerouslySetInnerHTML={{ __html: renderMath(node.attrs.latex, false, ctx.macros, ctx.macroKey) }}
    />
  );
}

function DisplayMathView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const ctx = usePosterCtx();
  const open = () =>
    useDialogs.getState().set({
      math: {
        latex: node.attrs.latex,
        display: true,
        numbered: node.attrs.numbered,
        onSave: (latex, numbered) => updateAttributes({ latex, numbered }),
        onRemove: deleteNode,
      },
    });
  return (
    <NodeViewWrapper className="ps-dmath" style={{ fontSize: node.attrs.size ? `var(--fs-${node.attrs.size})` : undefined, cursor: 'pointer' }} onClick={open}>
      <span dangerouslySetInnerHTML={{ __html: renderMath(node.attrs.latex, true, ctx.macros, ctx.macroKey) }} />
      {node.attrs.numbered && <span className="ps-eqno">(#)</span>}
    </NodeViewWrapper>
  );
}

function CitationView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const ctx = usePosterCtx();
  const open = () =>
    useDialogs.getState().set({ cite: { keys: node.attrs.keys ?? [], onSave: (keys) => updateAttributes({ keys }), onRemove: deleteNode } });
  return (
    <NodeViewWrapper as="span" className="ps-cite" onClick={open} title="Click to change citation">
      {citationText(node.attrs.keys ?? [], ctx)}
    </NodeViewWrapper>
  );
}

function RawInlineView({ node, updateAttributes }: NodeViewProps) {
  const open = () =>
    useDialogs.getState().set({
      prompt: { title: 'Inline LaTeX', label: 'LaTeX code', value: node.attrs.latex, mono: true, onSave: (latex) => updateAttributes({ latex }) },
    });
  return (
    <NodeViewWrapper as="span" className="ps-rawinline" onClick={open} title="Raw LaTeX – click to edit">
      {node.attrs.latex}
    </NodeViewWrapper>
  );
}

function FigureView({ node, updateAttributes, selected }: NodeViewProps) {
  const ctx = usePosterCtx();
  const pick = () => useDialogs.getState().set({ asset: { current: node.attrs.asset, onPick: (asset) => updateAttributes({ asset }) } });
  return (
    <NodeViewWrapper as="figure" style={{ textAlign: node.attrs.align }} onDoubleClick={pick}>
      {node.attrs.asset ? (
        <img
          src={urls.preview(ctx.slug, node.attrs.asset, ctx.assetsVersion)}
          style={{ width: `${node.attrs.widthPct}%`, outline: selected ? '0.1cm solid #2563eb' : undefined }}
          alt=""
          draggable={false}
        />
      ) : (
        <button onClick={pick}>Choose image…</button>
      )}
    </NodeViewWrapper>
  );
}

const atomInline = (name: string, attrs: Record<string, any>, view: any, cls: string) =>
  Node.create({
    name,
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    addAttributes() {
      return Object.fromEntries(Object.entries(attrs).map(([k, d]) => [k, { default: d }]));
    },
    parseHTML() {
      return [{ tag: `span[data-type="${name}"]` }];
    },
    renderHTML({ HTMLAttributes }) {
      return ['span', mergeAttributes(HTMLAttributes, { 'data-type': name, class: cls })];
    },
    addNodeView() {
      return ReactNodeViewRenderer(view, { as: 'span' });
    },
  });

const InlineMath = atomInline('inlineMath', { latex: '' }, InlineMathView, 'ps-imath');
const Citation = atomInline('citation', { keys: [] }, CitationView, 'ps-cite');
const RawInline = atomInline('rawInline', { latex: '' }, RawInlineView, 'ps-rawinline');

const DisplayMath = Node.create({
  name: 'displayMath',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return { latex: { default: '' }, numbered: { default: false }, size: { default: null } };
  },
  parseHTML: () => [{ tag: 'div[data-type="displayMath"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'displayMath' })],
  addNodeView() {
    return ReactNodeViewRenderer(DisplayMathView);
  },
});

const Figure = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      asset: { default: '' },
      widthPct: { default: 100 },
      align: { default: 'center' },
      // a caption doc: kept as JSON in the HTML so copy and paste keep it
      caption: {
        default: null,
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute('data-caption') ?? 'null');
          } catch {
            return null;
          }
        },
        renderHTML: (a) => (a.caption ? { 'data-caption': JSON.stringify(a.caption) } : {}),
      },
    };
  },
  parseHTML: () => [{ tag: 'figure[data-type="figure"]' }],
  renderHTML: ({ HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes, { 'data-type': 'figure' })],
  addNodeView() {
    return ReactNodeViewRenderer(FigureView);
  },
});

export const posterExtensions = [
  StarterKit.configure({
    heading: false,
    codeBlock: false,
    code: false,
    blockquote: false,
    horizontalRule: false,
    undoRedo: false, // the app has one undo history for everything
    trailingNode: false,
    link: { openOnClick: false, autolink: true },
  }),
  TextStyle,
  Color,
  SizeMark,
  Superscript,
  Subscript,
  InlineMath,
  Citation,
  RawInline,
  DisplayMath,
  Figure,
];

/** Enter and Escape end caption editing (a caption is one paragraph). */
const CaptionKeys = Extension.create({
  name: 'captionKeys',
  addKeyboardShortcuts() {
    const done = () => {
      useUI.getState().setEditing(null);
      return true;
    };
    return { Enter: done, 'Shift-Enter': done };
  },
});

/** Figure captions: one paragraph with the same marks and inline nodes as text, no lists or blocks. */
export const captionExtensions = [
  StarterKit.configure({
    document: false,
    heading: false,
    codeBlock: false,
    code: false,
    blockquote: false,
    horizontalRule: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    hardBreak: false,
    undoRedo: false,
    trailingNode: false,
    link: { openOnClick: false, autolink: true },
  }),
  Node.create({ name: 'doc', topNode: true, content: 'paragraph' }),
  CaptionKeys,
  TextStyle,
  Color,
  SizeMark,
  Superscript,
  Subscript,
  InlineMath,
  Citation,
  RawInline,
];
