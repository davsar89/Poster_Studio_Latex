/**
 * Text typed into a field but not committed yet. Fields commit on blur / Enter to keep the undo history clean;
 * while they hold uncommitted text they register here, so that saving, compiling, downloading and leaving the
 * page commit it first, and the save status does not say "Saved" while it would be lost.
 */
import { useEffect, useRef } from 'react';
import { create } from 'zustand';

const commits = new Map<symbol, () => void>();

export const usePendingEdits = create<{ count: number }>(() => ({ count: 0 }));
const sync = () => {
  if (usePendingEdits.getState().count !== commits.size) usePendingEdits.setState({ count: commits.size });
};

/** Commit the uncommitted text of every field. */
export function flushPendingEdits() {
  const list = [...commits.values()];
  commits.clear();
  sync();
  for (const commit of list) commit();
}

/** Registers a field while `dirty` (its text differs from the document); `commit` applies its current text. */
export function usePendingEdit(dirty: boolean, commit: () => void) {
  const key = useRef<symbol | null>(null);
  key.current ??= Symbol('field');
  const latest = useRef(commit);
  latest.current = commit;
  useEffect(() => {
    const k = key.current!;
    if (dirty) commits.set(k, () => latest.current());
    else commits.delete(k);
    sync();
  }, [dirty]);
  useEffect(
    () => () => {
      commits.delete(key.current!);
      sync();
    },
    [],
  );
}
