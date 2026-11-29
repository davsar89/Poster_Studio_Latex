/**
 * Writes refs.bib of the open poster. Every change goes through here (reference edits, version restores, undo and
 * redo of those): the text shows at once, the writes reach the disk in order, and saves, compiles and downloads
 * wait for them with bibWritten(), so a PDF is never built from an older refs.bib than the one on screen.
 */
import { toast } from 'sonner';
import { api } from '../api';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';

let chain: Promise<unknown> = Promise.resolve();
let inFlight = 0;

export function writeBib(text: string): Promise<void> {
  const slug = useDoc.getState().slug;
  useUI.getState().set({ bibText: text });
  if (!slug) return Promise.resolve();
  inFlight++;
  const job = chain
    .then(() => api.saveBib(slug, text))
    .then(
      ({ entries }) => {
        if (useDoc.getState().slug === slug && useUI.getState().bibText === text) useUI.getState().set({ bib: entries });
      },
      async (e: unknown) => {
        toast.error(`Could not save the references: ${(e as Error).message}`);
        // Show what is really on disk, so the screen and the PDF agree.
        const disk = await api.bib(slug).catch(() => null);
        if (disk && useDoc.getState().slug === slug) useUI.getState().set({ bib: disk.entries, bibText: disk.text });
      },
    )
    .finally(() => inFlight--);
  chain = job;
  return job;
}

/** Resolves when every refs.bib write started so far has finished. */
export const bibWritten = (): Promise<void> => chain.then(() => undefined);

/** A refs.bib write has not reached the disk yet. */
export const bibBusy = () => inFlight > 0;
