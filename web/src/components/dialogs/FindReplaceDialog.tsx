import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, ChevronUp, Replace, Search, X } from 'lucide-react';
import { elementLabel, walkElements, walkRich, type Poster, type RichNode } from '@ps/shared';
import { useDialogs } from '../../store/dialogs';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { Button, cx, inputCls } from '../ui/primitives';

interface Match {
  id: string;
  where: string;
  snippet: string;
  count: number;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function makeRe(query: string, matchCase: boolean) {
  if (!query) return null;
  return new RegExp(escapeRe(query), matchCase ? 'g' : 'gi');
}

function countIn(text: string, re: RegExp): number {
  re.lastIndex = 0;
  let n = 0;
  while (re.exec(text)) n++;
  return n;
}

function makeSnippet(text: string, re: RegExp): string {
  re.lastIndex = 0;
  const m = re.exec(text);
  if (!m) return text.slice(0, 80);
  const start = Math.max(0, m.index - 24);
  const end = Math.min(text.length, m.index + m[0].length + 40);
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

function collectTextFromRich(node: RichNode | undefined): string[] {
  const out: string[] = [];
  walkRich(node, (n) => {
    if (n.type === 'text' && n.text) out.push(n.text);
    else if ((n.type === 'inlineMath' || n.type === 'displayMath' || n.type === 'rawInline') && n.attrs?.latex) out.push(String(n.attrs.latex));
  });
  return out;
}

function findMatches(poster: Poster, query: string, matchCase: boolean): Match[] {
  const re = makeRe(query, matchCase);
  if (!re) return [];
  const matches: Match[] = [];
  for (const col of poster.columns) {
    for (const block of col.blocks) {
      const n = countIn(block.title, re);
      if (n > 0) matches.push({ id: block.id, where: 'Section title', snippet: makeSnippet(block.title, re), count: n });
    }
  }
  walkElements(poster, (el) => {
    const parts: string[] = [];
    if (el.type === 'text') parts.push(...collectTextFromRich(el.doc));
    else if (el.type === 'image' && el.caption) parts.push(...collectTextFromRich(el.caption));
    else if (el.type === 'equation') parts.push(el.latex);
    else if (el.type === 'raw') parts.push(el.latex);
    if (!parts.length) return;
    const joined = parts.join(' ');
    const n = countIn(joined, re);
    if (n > 0) matches.push({ id: el.id, where: elementLabel(el), snippet: makeSnippet(joined, re), count: n });
  });
  return matches;
}

function replaceInRich(node: RichNode | undefined, re: RegExp, replacement: string): number {
  let replaced = 0;
  walkRich(node, (n) => {
    if (n.type === 'text' && n.text) {
      const c = countIn(n.text, re);
      if (c) {
        n.text = n.text.replace(re, replacement);
        replaced += c;
      }
    } else if ((n.type === 'inlineMath' || n.type === 'displayMath' || n.type === 'rawInline') && typeof n.attrs?.latex === 'string') {
      const c = countIn(n.attrs.latex, re);
      if (c) {
        n.attrs.latex = n.attrs.latex.replace(re, replacement);
        replaced += c;
      }
    }
  });
  return replaced;
}

function replaceInPoster(poster: Poster, query: string, replacement: string, matchCase: boolean, targetId?: string): number {
  const re = makeRe(query, matchCase);
  if (!re) return 0;
  let total = 0;
  for (const col of poster.columns) {
    for (const block of col.blocks) {
      if (targetId && block.id !== targetId) continue;
      const c = countIn(block.title, re);
      if (c) {
        block.title = block.title.replace(re, replacement);
        total += c;
      }
    }
  }
  walkElements(poster, (el) => {
    if (targetId && el.id !== targetId) return;
    if (el.type === 'text') total += replaceInRich(el.doc, re, replacement);
    else if (el.type === 'image' && el.caption) total += replaceInRich(el.caption, re, replacement);
    else if (el.type === 'equation') {
      const c = countIn(el.latex, re);
      if (c) {
        el.latex = el.latex.replace(re, replacement);
        total += c;
      }
    } else if (el.type === 'raw') {
      const c = countIn(el.latex, re);
      if (c) {
        el.latex = el.latex.replace(re, replacement);
        total += c;
      }
    }
  });
  return total;
}

/** Floating Find & Replace bar (Ctrl+F / Ctrl+H) searching across titles, text, captions, equations and raw LaTeX. */
export function FindReplaceBar() {
  const open = useDialogs((s) => s.findOpen);
  const poster = useDoc((s) => s.poster);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [index, setIndex] = useState(0);

  const matches = useMemo(() => (poster && query ? findMatches(poster, query, matchCase) : []), [poster, query, matchCase]);
  const totalOccurrences = useMemo(() => matches.reduce((a, m) => a + m.count, 0), [matches]);

  if (!open || !poster) return null;

  const currentIdx = matches.length ? ((index % matches.length) + matches.length) % matches.length : 0;
  const current = matches[currentIdx];

  const jump = (nextIdx: number) => {
    if (!matches.length) return;
    const i = ((nextIdx % matches.length) + matches.length) % matches.length;
    setIndex(i);
    useUI.getState().set({ view: useUI.getState().view === 'pdf' ? 'split' : useUI.getState().view });
    useUI.getState().focus(matches[i].id);
  };

  const replaceOne = () => {
    if (!current || !query) return;
    let count = 0;
    useDoc.getState().apply(`Replace "${query}"`, (p) => {
      count = replaceInPoster(p, query, replacement, matchCase, current.id);
    });
    if (count) toast.success(`Replaced ${count} occurrence${count === 1 ? '' : 's'} in item`);
  };

  const replaceAll = () => {
    if (!query || !matches.length) return;
    let count = 0;
    useDoc.getState().apply(`Replace all "${query}"`, (p) => {
      count = replaceInPoster(p, query, replacement, matchCase);
    });
    if (count) toast.success(`Replaced ${count} occurrence${count === 1 ? '' : 's'} (Ctrl+Z to undo)`);
  };

  const close = () => useDialogs.getState().set({ findOpen: false });

  return (
    <div
      role="region"
      aria-label="Find and replace"
      className="fixed top-14 right-6 z-40 w-[23rem] rounded-xl border border-neutral-200 bg-white p-3 shadow-2xl"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') close();
      }}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800">
          <Search className="size-3.5 text-accent-700" /> Find &amp; replace
        </span>
        <button aria-label="Close find and replace" className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700" onClick={close}>
          <X className="size-3.5" />
        </button>
      </div>
      <div className="space-y-2">
        <div className="flex items-center gap-1">
          <input
            autoFocus
            className={cx(inputCls, 'flex-1')}
            placeholder="Find in titles, text, math, captions…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                jump(e.shiftKey ? currentIdx - 1 : currentIdx + 1);
              }
            }}
          />
          <button
            title="Match case"
            aria-pressed={matchCase}
            onClick={() => setMatchCase((v) => !v)}
            className={cx(
              'h-8 rounded-md border px-2 text-xs font-semibold',
              matchCase ? 'border-accent-500 bg-accent-100 text-accent-800' : 'border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-50',
            )}
          >
            Aa
          </button>
          <button
            aria-label="Previous match"
            disabled={!matches.length}
            onClick={() => jump(currentIdx - 1)}
            className="flex size-8 items-center justify-center rounded-md border border-neutral-300 text-neutral-600 hover:bg-neutral-50 disabled:opacity-35"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            aria-label="Next match"
            disabled={!matches.length}
            onClick={() => jump(currentIdx + 1)}
            className="flex size-8 items-center justify-center rounded-md border border-neutral-300 text-neutral-600 hover:bg-neutral-50 disabled:opacity-35"
          >
            <ChevronDown className="size-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <input
            className={cx(inputCls, 'flex-1')}
            placeholder="Replace with…"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                replaceOne();
              }
            }}
          />
          <Button size="sm" variant="secondary" disabled={!current} onClick={replaceOne} title="Replace in selected item">
            <Replace className="size-3.5" /> Item
          </Button>
          <Button size="sm" variant="primary" disabled={!matches.length} onClick={replaceAll}>
            All
          </Button>
        </div>
        <div className="flex items-center justify-between text-[0.6875rem] text-neutral-500">
          <span>
            {!query
              ? 'Type to search across the whole poster'
              : matches.length
                ? `Item ${currentIdx + 1} of ${matches.length} (${totalOccurrences} match${totalOccurrences === 1 ? '' : 'es'})`
                : 'No matches found'}
          </span>
          {current && (
            <button className="font-medium text-accent-700 hover:underline" onClick={() => jump(currentIdx)}>
              Focus item
            </button>
          )}
        </div>
        {current && (
          <div className="rounded-md bg-neutral-50 px-2 py-1.5 text-[0.6875rem]">
            <div className="truncate font-medium text-neutral-700">{current.where}</div>
            <div className="truncate text-neutral-500">{current.snippet}</div>
          </div>
        )}
      </div>
    </div>
  );
}
