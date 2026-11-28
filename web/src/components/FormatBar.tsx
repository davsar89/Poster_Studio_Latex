import { useEditorState } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import { Popover } from 'radix-ui';
import {
  Bold,
  Check,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListOrdered,
  Quote,
  RemoveFormatting,
  Sigma,
  SquareFunction,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
} from 'lucide-react';
import { SIZES, SIZE_LABEL, newElement, findById, type SizeName } from '@ps/shared';
import { useDialogs } from '../store/dialogs';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';
import * as ops from '../store/ops';
import { setElementProp } from '../lib/actions';
import { Button, IconButton, cx } from './ui/primitives';

/** Formatting toolbar shown while a text element or a caption is being edited. */
export function FormatBar() {
  const editor = useDialogs((s) => s.activeEditor);
  const editingId = useUI((s) => s.editingId);
  if (!editor || !editingId) return null;
  return <FormatBarInner editor={editor} elementId={editingId} />;
}

function FormatBarInner({ editor, elementId }: { editor: Editor; elementId: string }) {
  const theme = useDoc((s) => s.poster?.theme);
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      sup: e.isActive('superscript'),
      sub: e.isActive('subscript'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      inList: e.isActive('listItem'),
      link: e.isActive('link'),
      color: (e.getAttributes('textStyle').color as string | undefined) ?? null,
      size: (e.getAttributes('size').size as SizeName | undefined) ?? null,
    }),
  });
  const chain = () => editor.chain().focus();
  const swatches = theme ? [theme.colors.text, theme.colors.primary, theme.colors.secondary, theme.colors.alertTitle, '#0f766e', '#b45309'] : [];

  const insertMath = () => {
    const { from, to } = editor.state.selection;
    const selected = editor.state.doc.textBetween(from, to);
    useDialogs.getState().set({
      math: {
        latex: selected,
        display: false,
        title: 'Inline math',
        onSave: (latex) => editor.chain().focus().insertContentAt({ from, to }, { type: 'inlineMath', attrs: { latex } }).run(),
      },
    });
  };
  const insertDisplayMath = () =>
    useDialogs.getState().set({
      math: {
        latex: '',
        display: true,
        numbered: true,
        onSave: (latex, numbered) => editor.chain().focus().insertContent({ type: 'displayMath', attrs: { latex, numbered } }).run(),
      },
    });
  const insertCite = () => {
    const pos = editor.state.selection.to;
    useDialogs.getState().set({
      cite: { keys: [], onSave: (keys) => editor.chain().focus().insertContentAt(pos, [{ type: 'text', text: ' ' }, { type: 'citation', attrs: { keys } }]).run() },
    });
  };
  const insertImageHere = () => {
    if (st.inList) {
      // inside a list: the figure belongs to the list item
      useDialogs.getState().set({
        asset: { onPick: (asset) => editor.chain().focus().insertContent({ type: 'figure', attrs: { asset, widthPct: 90, align: 'center' } }).run() },
      });
      return;
    }
    // otherwise: split the text at the cursor and put an image element in between
    const at = editor.state.selection.$from.index(0) + 1;
    useDialogs.getState().set({
      asset: {
        onPick: (asset) => {
          const img = newElement('image', { asset });
          useUI.getState().setEditing(null);
          useDoc.getState().apply('Insert image in text', (p) => {
            ops.splitText(p, elementId, at);
            const f = findById(p, elementId);
            if (f?.kind === 'element') ops.insertElement(p, f.container.id, f.index + 1, img);
          });
          useUI.getState().select(img.id);
        },
      },
    });
  };
  const setLink = () => {
    const prev = editor.getAttributes('link').href ?? 'https://';
    useDialogs.getState().set({
      prompt: {
        title: 'Link',
        label: 'Web address (leave empty to remove)',
        value: prev,
        onSave: (href) => (href.trim() ? chain().extendMarkRange('link').setLink({ href: href.trim() }).run() : chain().unsetLink().run()),
      },
    });
  };
  const elementSize = useDoc((s) => {
    const f = s.poster ? findById(s.poster, elementId) : null;
    return f?.kind === 'element' ? f.element.size : undefined;
  });
  const isCaption = useDoc((s) => {
    const f = s.poster ? findById(s.poster, elementId) : null;
    return f?.kind === 'element' && f.element.type === 'image';
  });
  // Buttons for nodes the editor cannot hold (lists, equations, figures in a caption) are left out.
  const can = (node: string) => !!editor.schema.nodes[node];

  return (
    <div className="flex h-11 flex-none items-center gap-0.5 overflow-x-auto border-b border-neutral-200 bg-white px-2 shadow-[0_1px_0_rgba(0,0,0,0.02)]" onMouseDown={(e) => e.target instanceof HTMLButtonElement && e.preventDefault()}>
      <span className="mr-1 rounded bg-accent-100 px-1.5 py-0.5 text-[0.6875rem] font-medium text-accent-800">{isCaption ? 'Editing caption' : 'Editing text'}</span>
      <IconButton label="Bold" shortcut="Ctrl+B" active={st.bold} onClick={() => chain().toggleBold().run()}>
        <Bold className="size-4" />
      </IconButton>
      <IconButton label="Italic" shortcut="Ctrl+I" active={st.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic className="size-4" />
      </IconButton>
      <IconButton label="Underline" shortcut="Ctrl+U" active={st.underline} onClick={() => chain().toggleUnderline().run()}>
        <Underline className="size-4" />
      </IconButton>
      <IconButton label="Strikethrough" active={st.strike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough className="size-4" />
      </IconButton>
      <IconButton label="Superscript" active={st.sup} onClick={() => chain().toggleMark('superscript').run()}>
        <Superscript className="size-4" />
      </IconButton>
      <IconButton label="Subscript" active={st.sub} onClick={() => chain().toggleMark('subscript').run()}>
        <Subscript className="size-4" />
      </IconButton>

      <Divider />
      <Popover.Root>
        <Popover.Trigger asChild>
          <button className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-neutral-100" aria-label="Text colour">
            <span className="size-4 rounded border border-neutral-300" style={{ background: st.color ?? theme?.colors.text }} />
            Colour
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content sideOffset={6} className="z-50 rounded-lg border border-neutral-200 bg-white p-2 shadow-xl">
            <div className="flex gap-1.5">
              {swatches.map((c) => (
                <button key={c} className="size-7 rounded-md border border-neutral-200" style={{ background: c }} onClick={() => chain().setColor(c).run()} aria-label={c} />
              ))}
              <input type="color" className="h-7 w-8 cursor-pointer rounded border border-neutral-300 p-0.5" onChange={(e) => chain().setColor(e.target.value).run()} aria-label="Custom colour" />
            </div>
            <button className="mt-2 w-full rounded-md py-1 text-xs text-neutral-600 hover:bg-neutral-100" onClick={() => chain().unsetColor().run()}>
              Default colour
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      <select
        aria-label="Size of selected text"
        className="h-8 rounded-md border border-transparent bg-transparent px-1 text-xs hover:bg-neutral-100"
        value={st.size ?? ''}
        onChange={(e) => (e.target.value ? chain().setMark('size', { size: e.target.value }).run() : chain().unsetMark('size').run())}
      >
        <option value="">Size: auto</option>
        {SIZES.slice(2).map((s) => (
          <option key={s} value={s}>
            {SIZE_LABEL[s]}
          </option>
        ))}
      </select>

      {can('bulletList') && (
        <>
          <Divider />
          <IconButton label="Bullet list" active={st.bullet} onClick={() => chain().toggleBulletList().run()}>
            <List className="size-4" />
          </IconButton>
          <IconButton label="Numbered list" active={st.ordered} onClick={() => chain().toggleOrderedList().run()}>
            <ListOrdered className="size-4" />
          </IconButton>
          <IconButton label="Indent (nested point)" shortcut="Tab" disabled={!st.inList} onClick={() => chain().sinkListItem('listItem').run()}>
            <IndentIncrease className="size-4" />
          </IconButton>
          <IconButton label="Outdent" shortcut="Shift+Tab" disabled={!st.inList} onClick={() => chain().liftListItem('listItem').run()}>
            <IndentDecrease className="size-4" />
          </IconButton>
        </>
      )}

      <Divider />
      <IconButton label="Inline math" shortcut="Ctrl+M" onClick={insertMath}>
        <Sigma className="size-4" />
      </IconButton>
      {can('displayMath') && (
        <IconButton label="Display equation" onClick={insertDisplayMath}>
          <SquareFunction className="size-4" />
        </IconButton>
      )}
      <IconButton label="Cite a reference" shortcut="@" onClick={insertCite}>
        <Quote className="size-4" />
      </IconButton>
      {can('figure') && (
        <IconButton label={st.inList ? 'Insert image in this list item' : 'Insert image here (splits the text)'} onClick={insertImageHere}>
          <ImageIcon className="size-4" />
        </IconButton>
      )}
      <IconButton label="Link" active={st.link} onClick={setLink}>
        <Link className="size-4" />
      </IconButton>
      <IconButton label="Clear formatting" onClick={() => chain().unsetAllMarks().run()}>
        <RemoveFormatting className="size-4" />
      </IconButton>

      {!isCaption && (
        <>
          <Divider />
          <label className="flex items-center gap-1 text-xs text-neutral-500">
            Block size
            <select
              className="h-8 rounded-md border border-transparent bg-transparent px-1 text-xs text-neutral-800 hover:bg-neutral-100"
              value={elementSize ?? ''}
              onChange={(e) => useDoc.getState().apply('Text size', (p) => setElementProp(p, elementId, { size: (e.target.value || undefined) as SizeName | undefined }))}
            >
              <option value="">Default</option>
              {SIZES.slice(2).map((s) => (
                <option key={s} value={s}>
                  {SIZE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <div className="flex-1" />
      <Button size="sm" variant="primary" onClick={() => useUI.getState().setEditing(null)} className={cx('ml-2')}>
        <Check className="size-3.5" /> Done <span className="opacity-70">Esc</span>
      </Button>
    </div>
  );
}

const Divider = () => <div className="mx-1 h-5 w-px flex-none bg-neutral-200" />;
