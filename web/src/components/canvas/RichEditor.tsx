import { useEffect, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Extensions } from '@tiptap/core';
import type { Poster, RichDoc } from '@ps/shared';
import { findById } from '@ps/shared';
import { captionExtensions, posterExtensions } from './extensions';
import { useDoc } from '../../store/doc';
import { useDialogs } from '../../store/dialogs';
import { useUI } from '../../store/ui';

interface Props {
  doc: RichDoc;
  extensions: Extensions;
  /** Undo label and merge group of the edits. */
  label: string;
  group: string;
  /** Stores the edited document in the poster draft. */
  write: (p: Poster, doc: RichDoc) => void;
  /** Class of the editable element, and of the wrapper. */
  className: string;
  wrapClass?: string;
}

/** In-place rich text editor. Changes go through the global undo history. */
function RichEditor({ doc, extensions, label, group, write, className, wrapClass }: Props) {
  const lastJson = useRef(JSON.stringify(doc));
  const editor = useEditor({
    extensions,
    content: doc,
    autofocus: 'end',
    editorProps: {
      attributes: { class: className },
      handleTextInput: (view, from, to, text) => {
        // Typing "@" opens the citation picker.
        if (text !== '@') return false;
        const ed = useDialogs.getState().activeEditor;
        if (!ed) return false;
        useDialogs.getState().set({
          cite: {
            keys: [],
            onSave: (keys) => ed.chain().focus().insertContentAt({ from, to }, { type: 'citation', attrs: { keys } }).run(),
          },
        });
        void view;
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      const json = editor.getJSON() as RichDoc;
      const s = JSON.stringify(json);
      if (s === lastJson.current) return;
      lastJson.current = s;
      useDoc.getState().apply(label, (p) => write(p, json), { group });
    },
  });

  // Undo/redo from outside: push the new content into the editor.
  useEffect(() => {
    if (!editor) return;
    const s = JSON.stringify(doc);
    if (s !== lastJson.current) {
      lastJson.current = s;
      editor.commands.setContent(doc, { emitUpdate: false });
    }
  }, [doc, editor]);

  useEffect(() => {
    if (!editor) return;
    useDialogs.getState().set({ activeEditor: editor });
    return () => {
      if (useDialogs.getState().activeEditor === editor) useDialogs.getState().set({ activeEditor: null });
    };
  }, [editor]);

  return (
    <div
      className={wrapClass}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          useUI.getState().setEditing(null);
        }
      }}
    >
      <EditorContent editor={editor} />
    </div>
  );
}

/** Editor for a text element's document. */
export function TextEditor({ elementId, doc }: { elementId: string; doc: RichDoc }) {
  return (
    <RichEditor
      doc={doc}
      extensions={posterExtensions}
      label="Edit text"
      group={`text:${elementId}`}
      className="ps-rich ps-editing"
      write={(p, json) => {
        const f = findById(p, elementId);
        if (f?.kind === 'element' && f.element.type === 'text') f.element.doc = json;
      }}
    />
  );
}

/** Editor for an image's caption (one paragraph). */
export function CaptionEditor({ elementId, doc }: { elementId: string; doc: RichDoc }) {
  return (
    <RichEditor
      doc={doc}
      extensions={captionExtensions}
      label="Edit caption"
      group={`caption:${elementId}`}
      className="ps-editing"
      wrapClass="ps-caption-edit"
      write={(p, json) => {
        const f = findById(p, elementId);
        if (f?.kind === 'element' && f.element.type === 'image') f.element.caption = json;
      }}
    />
  );
}
