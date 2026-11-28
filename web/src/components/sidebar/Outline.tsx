import { useState, type DragEvent } from 'react';
import { BookOpen, Code2, Columns2, Columns3, Eye, EyeOff, GripVertical, Image, LayoutPanelTop, MoveVertical, Plus, Sigma, Type } from 'lucide-react';
import { elementLabel, findById, type Block, type Column, type Element } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import * as ops from '../../store/ops';
import { setBlockProp, setElementProp } from '../../lib/actions';
import { setCurrentDrag, currentDrag, MIME_NODE } from '../canvas/dnd';
import { cx } from '../ui/primitives';
import { PanelTitle } from './Sidebar';

const ICON: Record<Element['type'], typeof Type> = {
  text: Type,
  image: Image,
  equation: Sigma,
  split: Columns2,
  flow: Columns3,
  spacer: MoveVertical,
  references: BookOpen,
  raw: Code2,
};

type DropPos = { id: string; pos: 'before' | 'after' | 'inside' } | null;

export function Outline() {
  const poster = useDoc((s) => s.poster)!;
  const [drop, setDrop] = useState<DropPos>(null);
  const totalW = poster.columns.reduce((a, c) => a + c.width, 0) || 1;

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-auto p-2" onDragEnd={() => setDrop(null)}>
      <PanelTitle
        title="Outline"
        hint="Click to select · drag to reorder · double-click a section on the poster to rename it"
      />
      {poster.columns.map((col, ci) => (
        <div key={col.id} className="mb-2">
          <ColumnRow col={col} index={ci} pct={(col.width / totalW) * 100} drop={drop} setDrop={setDrop} />
          {col.blocks.map((b) => (
            <BlockRow key={b.id} block={b} drop={drop} setDrop={setDrop} />
          ))}
        </div>
      ))}
      <button
        className="mt-1 flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-neutral-300 py-1.5 text-xs text-neutral-600 hover:border-accent-400 hover:text-accent-700"
        onClick={() => {
          let id = '';
          useDoc.getState().apply('Add column', (p) => (id = ops.addColumn(p, p.columns.length)));
          useUI.getState().select(id);
        }}
      >
        <Plus className="size-3.5" /> Add column
      </button>
    </div>
  );
}

function useRowDnd(id: string, kind: 'block' | 'element' | 'column', setDrop: (d: DropPos) => void) {
  return {
    onDragOver: (e: DragEvent) => {
      const d = currentDrag;
      if (!d || d.kind === 'asset' || d.kind === 'files') return;
      if (d.kind === 'block' && kind === 'element') return;
      if (d.kind === 'element' && kind === 'column') return;
      if (d.id === id) return;
      e.preventDefault();
      e.stopPropagation();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const pos = kind === 'column' ? 'inside' : d.kind === 'element' && kind === 'block' ? 'inside' : e.clientY < r.top + r.height / 2 ? 'before' : 'after';
      setDrop({ id, pos });
    },
    onDrop: (e: DragEvent) => {
      const d = currentDrag;
      setDrop(null);
      setCurrentDrag(null);
      useUI.getState().set({ dragging: false });
      if (!d || d.kind === 'asset' || d.kind === 'files') return;
      e.preventDefault();
      e.stopPropagation();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const after = e.clientY >= r.top + r.height / 2;
      const { apply, poster } = useDoc.getState();
      if (!poster) return;
      if (d.kind === 'block') {
        if (kind === 'column') return apply('Move section', (p) => ops.moveBlock(p, d.id, id, p.columns.find((c) => c.id === id)!.blocks.length));
        const col = poster.columns.find((c) => c.blocks.some((b) => b.id === id));
        if (!col) return;
        const idx = col.blocks.findIndex((b) => b.id === id) + (after ? 1 : 0);
        apply('Move section', (p) => ops.moveBlock(p, d.id, col.id, idx));
      } else if (d.kind === 'element') {
        if (kind === 'block') return apply('Move', (p) => ops.moveElement(p, d.id, id, 1e9));
        apply('Move', (p) => {
          if (ops.isInside(p, id, d.id)) return;
          const f = findById(p, id);
          if (f?.kind === 'element') ops.moveElement(p, d.id, f.container.id, f.index + (after ? 1 : 0));
        });
      }
    },
  };
}

function dragStart(e: DragEvent, kind: 'block' | 'element', id: string) {
  e.stopPropagation();
  setCurrentDrag({ kind, id });
  e.dataTransfer.setData(MIME_NODE, id);
  e.dataTransfer.effectAllowed = 'move';
  useUI.getState().set({ dragging: true });
}

function rowCls(selected: boolean, d: DropPos, id: string) {
  return cx(
    'group relative flex h-7 cursor-default items-center gap-1.5 rounded-md pr-1 text-[0.7812rem]',
    selected ? 'bg-accent-100 text-accent-900' : 'text-neutral-700 hover:bg-neutral-100',
    d?.id === id && d.pos === 'before' && 'shadow-[inset_0_2px_0_#2563eb]',
    d?.id === id && d.pos === 'after' && 'shadow-[inset_0_-2px_0_#2563eb]',
    d?.id === id && d.pos === 'inside' && 'ring-2 ring-sel ring-inset',
  );
}

function reveal(id: string) {
  useUI.getState().select(id);
  document.querySelector(`[data-block-id="${id}"],[data-el-id="${id}"],[data-column-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

function ColumnRow({ col, index, pct, drop, setDrop }: { col: Column; index: number; pct: number; drop: DropPos; setDrop: (d: DropPos) => void }) {
  const selected = useUI((s) => s.selectedId === col.id);
  const dnd = useRowDnd(col.id, 'column', setDrop);
  return (
    <div className={cx(rowCls(selected, drop, col.id), 'pl-1 font-semibold')} onClick={() => reveal(col.id)} {...dnd}>
      <span className="text-[0.6875rem] tracking-wide text-neutral-500 uppercase">Column {index + 1}</span>
      <span className="text-[0.6875rem] font-normal text-neutral-400">{Math.round(pct)}%</span>
      <span className="flex-1" />
      <button
        className="rounded p-0.5 text-neutral-400 opacity-0 group-hover:opacity-100 hover:bg-neutral-200 hover:text-neutral-700"
        title="Add a section to this column"
        onClick={(e) => {
          e.stopPropagation();
          let id = '';
          useDoc.getState().apply('Add section', (p) => (id = ops.addBlock(p, col.id, col.blocks.length)));
          useUI.getState().select(id);
        }}
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

function BlockRow({ block, drop, setDrop }: { block: Block; drop: DropPos; setDrop: (d: DropPos) => void }) {
  const selected = useUI((s) => s.selectedId === block.id);
  const dnd = useRowDnd(block.id, 'block', setDrop);
  return (
    <div>
      <div draggable onDragStart={(e) => dragStart(e, 'block', block.id)} className={cx(rowCls(selected, drop, block.id), 'pl-1')} onClick={() => reveal(block.id)} onDoubleClick={() => useUI.getState().focus(block.id)} {...dnd}>
        <GripVertical className="size-3.5 flex-none cursor-grab text-neutral-300 group-hover:text-neutral-500" />
        <LayoutPanelTop className="size-3.5 flex-none text-accent-700" />
        <span className={cx('min-w-0 flex-1 truncate font-medium', block.hidden && 'line-through opacity-50')}>{block.title || 'Untitled section'}</span>
        <HideToggle hidden={!!block.hidden} onToggle={() => useDoc.getState().apply(block.hidden ? 'Show section' : 'Hide section', (p) => setBlockProp(p, block.id, { hidden: !block.hidden }))} />
      </div>
      <div className="ml-3 border-l border-neutral-200 pl-1">
        {block.content.map((el) => (
          <ElementRow key={el.id} el={el} depth={0} drop={drop} setDrop={setDrop} />
        ))}
      </div>
    </div>
  );
}

function ElementRow({ el, depth, drop, setDrop }: { el: Element; depth: number; drop: DropPos; setDrop: (d: DropPos) => void }) {
  const selected = useUI((s) => s.selectedId === el.id);
  const dnd = useRowDnd(el.id, 'element', setDrop);
  const Icon = ICON[el.type];
  const children = el.type === 'split' ? el.columns.flatMap((c) => c.content) : el.type === 'flow' ? el.content : [];
  return (
    <div>
      <div draggable onDragStart={(e) => dragStart(e, 'element', el.id)} className={cx(rowCls(selected, drop, el.id), 'pl-1')} onClick={() => reveal(el.id)} {...dnd}>
        <GripVertical className="size-3.5 flex-none cursor-grab text-neutral-300 group-hover:text-neutral-500" />
        <Icon className="size-3.5 flex-none text-neutral-500" />
        <span className={cx('min-w-0 flex-1 truncate', el.hidden && 'line-through opacity-50')}>{elementLabel(el)}</span>
        <HideToggle hidden={!!el.hidden} onToggle={() => useDoc.getState().apply(el.hidden ? 'Show' : 'Hide', (p) => setElementProp(p, el.id, { hidden: !el.hidden }))} />
      </div>
      {children.length > 0 && (
        <div className="ml-3 border-l border-neutral-200 pl-1">
          {children.map((c) => (
            <ElementRow key={c.id} el={c} depth={depth + 1} drop={drop} setDrop={setDrop} />
          ))}
        </div>
      )}
    </div>
  );
}

function HideToggle({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  return (
    <button
      className={cx('rounded p-0.5 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700', !hidden && 'opacity-0 group-hover:opacity-100')}
      title={hidden ? 'Show (currently hidden from the poster)' : 'Hide from the poster (keeps it here)'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
    </button>
  );
}
