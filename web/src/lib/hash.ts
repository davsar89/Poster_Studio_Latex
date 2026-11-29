import { useMemo } from 'react';
import { usedAssets, type Poster } from '@ps/shared';
import type { AssetInfo } from '../api';
import { useDoc } from '../store/doc';
import { useUI } from '../store/ui';

const cache = new WeakMap<Poster, string>();

/** Object keys in sorted order: the server saves keys in schema order, the editor in the order it made them. */
const sortedKeys = (_k: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]])) : v;

/** Two FNV-1a style 32-bit hashes and the length of a string. */
function fnv(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16) + s.length.toString(36);
}

/**
 * Content fingerprint of the poster (FNV-1a over its JSON, keys sorted so that the same content always
 * gives the same value, whatever the key order).
 */
export function posterHash(p: Poster | null | undefined): string {
  if (!p) return '';
  let h = cache.get(p);
  if (h) return h;
  h = fnv(JSON.stringify(p, sortedKeys));
  cache.set(p, h);
  return h;
}

/**
 * Fingerprint of everything a PDF is built from: the poster, refs.bib and the files of the images it uses
 * (name, size, modification time). Identifies which version a PDF was built from, so that editing a reference
 * or replacing an image also makes the PDF outdated.
 */
export function buildFingerprint(poster: Poster | null | undefined, bibText: string, assets: readonly AssetInfo[]): string {
  if (!poster) return '';
  const byName = new Map(assets.map((a) => [a.name, a]));
  const files = usedAssets(poster)
    .sort()
    .map((n) => {
      const a = byName.get(n);
      return a ? `${n}:${a.size}:${Math.round(a.mtime)}` : `${n}:missing`;
    })
    .join('\n');
  return `${posterHash(poster)}.${fnv(bibText)}.${fnv(files)}`;
}

/** The fingerprint of the open poster, or '' while its references and image list are still loading. */
export function currentFingerprint(): string {
  const { bibText, assets, bibLoaded, assetsLoaded } = useUI.getState();
  return bibLoaded && assetsLoaded ? buildFingerprint(useDoc.getState().poster, bibText, assets) : '';
}

export function useBuildFingerprint(): string {
  const poster = useDoc((s) => s.poster);
  const bibText = useUI((s) => s.bibText);
  const assets = useUI((s) => s.assets);
  const ready = useUI((s) => s.bibLoaded && s.assetsLoaded);
  return useMemo(() => (ready ? buildFingerprint(poster, bibText, assets) : ''), [ready, poster, bibText, assets]);
}
