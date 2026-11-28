import type { ElementType } from '@ps/shared';
import { BookOpen, Code2, Columns2, Columns3, Image, MoveVertical, PanelTop, Sigma, Type } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { insertBlock, insertElement, type InsertTarget } from '../lib/actions';

export const ELEMENT_KINDS: { type: ElementType; icon: LucideIcon; label: string; hint: string; advanced?: boolean }[] = [
  { type: 'text', icon: Type, label: 'Text', hint: 'Paragraphs, bullet lists, inline math, citations' },
  { type: 'image', icon: Image, label: 'Image', hint: 'Figure or photo (PNG, JPG, PDF, EPS, SVG)' },
  { type: 'equation', icon: Sigma, label: 'Equation', hint: 'Display equation, typed visually' },
  { type: 'split', icon: Columns2, label: 'Side by side', hint: 'Two or more columns: text next to a figure' },
  { type: 'flow', icon: Columns3, label: 'Column flow', hint: 'Content that flows across 2–3 columns' },
  { type: 'references', icon: BookOpen, label: 'References', hint: 'Bibliography of everything you cite' },
  { type: 'spacer', icon: MoveVertical, label: 'Spacer', hint: 'Extra vertical space', advanced: true },
  { type: 'raw', icon: Code2, label: 'Raw LaTeX', hint: 'Escape hatch: any LaTeX code', advanced: true },
];

/** List of insertable things; used in the sidebar, menus and "+" popovers. */
export function InsertList({ target, onDone, compact }: { target?: InsertTarget | null; onDone?: () => void; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      {ELEMENT_KINDS.map((k) => (
        <button
          key={k.type}
          className="group flex items-start gap-3 rounded-md px-2.5 py-2 text-left hover:bg-accent-50 focus-visible:bg-accent-50"
          onClick={() => {
            insertElement(k.type, target ?? undefined);
            onDone?.();
          }}
        >
          <k.icon className="mt-0.5 size-4 flex-none text-accent-700" />
          <span className="min-w-0">
            <span className="block font-medium text-neutral-800">
              {k.label}
              {k.advanced && <span className="ml-1.5 rounded bg-neutral-100 px-1 py-px text-[0.625rem] font-normal text-neutral-500">advanced</span>}
            </span>
            {!compact && <span className="block text-xs text-neutral-500">{k.hint}</span>}
          </span>
        </button>
      ))}
      {!target && (
        <>
          <div className="my-1 border-t border-neutral-200" />
          <button
            className="flex items-start gap-3 rounded-md px-2.5 py-2 text-left hover:bg-accent-50"
            onClick={() => {
              insertBlock();
              onDone?.();
            }}
          >
            <PanelTop className="mt-0.5 size-4 flex-none text-accent-700" />
            <span>
              <span className="block font-medium text-neutral-800">Section</span>
              {!compact && <span className="block text-xs text-neutral-500">A new titled block (e.g. Methods, Results)</span>}
            </span>
          </button>
        </>
      )}
    </div>
  );
}
