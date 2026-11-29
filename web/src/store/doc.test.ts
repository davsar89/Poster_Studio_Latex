import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blankPoster } from '@ps/shared';

// refs.bib writes go to the server: record them instead.
const disk = vi.hoisted(() => ({ bib: '' }));
vi.mock('../api', () => ({
  api: {
    saveBib: vi.fn(async (_slug: string, text: string) => {
      disk.bib = text;
      return { entries: [] };
    }),
    bib: vi.fn(async () => ({ text: disk.bib, entries: [] })),
  },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { useDoc } = await import('./doc');
const { useUI } = await import('./ui');
const { bibWritten } = await import('../lib/bib');

describe('undo history with refs.bib', () => {
  beforeEach(() => {
    const p = blankPoster();
    p.meta.title = 'Saved version';
    useDoc.getState().load('demo', p);
    disk.bib = '@book{a,title={Saved}}';
    useUI.getState().set({ bibText: disk.bib, bibLoaded: true });
  });

  it('undoing "Restore version" brings back both the newer poster and the newer references', async () => {
    const restored = structuredClone(useDoc.getState().poster!);
    // newer edits: title and a reference
    useDoc.getState().apply('Edit title', (d) => (d.meta.title = 'Newer title'));
    useDoc.getState().apply('Edit references', () => {}, { bib: '@book{a,title={Newer}}' });
    await bibWritten();
    // restore the saved version (poster + refs.bib) as one step
    useDoc.getState().apply('Restore version', (d) => Object.assign(d, restored), { bib: '@book{a,title={Saved}}' });
    await bibWritten();
    expect(useDoc.getState().poster!.meta.title).toBe('Saved version');
    expect(disk.bib).toContain('Saved');

    useDoc.getState().undo();
    await bibWritten();
    expect(useDoc.getState().poster!.meta.title).toBe('Newer title');
    expect(useUI.getState().bibText).toContain('Newer');
    expect(disk.bib).toContain('Newer');

    useDoc.getState().redo();
    await bibWritten();
    expect(useDoc.getState().poster!.meta.title).toBe('Saved version');
    expect(disk.bib).toContain('Saved');
  });

  it('never merges a references step into a grouped step', async () => {
    useDoc.getState().apply('Type', (d) => (d.meta.title = 'a'), { group: 'title' });
    useDoc.getState().apply('Edit references', () => {}, { bib: '@book{b,title={B}}' });
    useDoc.getState().apply('Type', (d) => (d.meta.title = 'ab'), { group: 'title' });
    await bibWritten();
    useDoc.getState().undo(); // the second typing step only
    await bibWritten();
    expect(useDoc.getState().poster!.meta.title).toBe('a');
    expect(disk.bib).toContain('{B}');
    useDoc.getState().undo(); // the references step
    await bibWritten();
    expect(disk.bib).toContain('Saved');
  });
});
