import { describe, expect, it } from 'vitest';
import { blankPoster } from '@ps/shared';
import { posterHash } from './hash';

describe('posterHash', () => {
  it('ignores key order (the server saves keys in schema order), not content', () => {
    const p = blankPoster();
    const reordered = JSON.parse(JSON.stringify(p, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v)));
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(p));
    expect(posterHash(reordered)).toBe(posterHash(p));
    const changed = structuredClone(p);
    changed.meta.title += '!';
    expect(posterHash(changed)).not.toBe(posterHash(p));
  });
});
