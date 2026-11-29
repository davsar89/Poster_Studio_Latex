import { describe, expect, it } from 'vitest';
import { blankPoster } from '@ps/shared';
import type { AssetInfo } from '../api';
import { buildFingerprint, posterHash } from './hash';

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

describe('buildFingerprint', () => {
  const file = (name: string, mtime: number, size = 100): AssetInfo => ({ name, size, kind: 'raster', ext: '.png', width: 10, height: 10, mtime });
  const p = blankPoster();
  p.theme.background = { type: 'image', color: '#ffffff', asset: 'used.png' };
  const files = [file('used.png', 1000), file('unused.png', 1000)];
  const base = buildFingerprint(p, '@book{a,title={Old}}', files);

  it('changes when refs.bib changes (a print PDF with old references is never "up to date")', () => {
    expect(buildFingerprint(p, '@book{a,title={Old}}', files)).toBe(base);
    expect(buildFingerprint(p, '@book{a,title={New}}', files)).not.toBe(base);
  });

  it('changes when a used image file is replaced, not when an unused one is', () => {
    expect(buildFingerprint(p, '@book{a,title={Old}}', [file('used.png', 2000), file('unused.png', 1000)])).not.toBe(base);
    expect(buildFingerprint(p, '@book{a,title={Old}}', [file('used.png', 1000, 101), file('unused.png', 1000)])).not.toBe(base);
    expect(buildFingerprint(p, '@book{a,title={Old}}', [file('used.png', 1000), file('unused.png', 5000)])).toBe(base);
    expect(buildFingerprint(p, '@book{a,title={Old}}', [file('unused.png', 1000)])).not.toBe(base);
  });
});
