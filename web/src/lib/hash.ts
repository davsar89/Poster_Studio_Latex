import type { Poster } from '@ps/shared';
import { useDoc } from '../store/doc';

const cache = new WeakMap<Poster, string>();

/** Object keys in sorted order: the server saves keys in schema order, the editor in the order it made them. */
const sortedKeys = (_k: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]])) : v;

/**
 * Content fingerprint of the poster (FNV-1a over its JSON, keys sorted so that the same content always
 * gives the same value, whatever the key order). Identifies which version a PDF was built from.
 */
export function posterHash(p: Poster | null | undefined): string {
  if (!p) return '';
  let h = cache.get(p);
  if (h) return h;
  const s = JSON.stringify(p, sortedKeys);
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  h = (a >>> 0).toString(16) + (b >>> 0).toString(16) + s.length.toString(36);
  cache.set(p, h);
  return h;
}

export const usePosterHash = () => useDoc((s) => posterHash(s.poster));
