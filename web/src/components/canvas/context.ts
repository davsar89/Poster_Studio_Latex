import { createContext, useContext } from 'react';
import type { BibEntry } from '@ps/shared';
import type { AssetInfo } from '../../api';

export interface PosterCtx {
  slug: string;
  macros: Record<string, string>;
  macroKey: string;
  eqNumbers: Map<string, number>;
  /** Figure numbers by image element id, when the theme numbers figures. */
  figNumbers: Map<string, number> | null;
  bib: Map<string, BibEntry>;
  citeCommand: 'citep' | 'citet' | 'cite';
  assets: Map<string, AssetInfo>;
  assetsVersion: number;
  interactive: boolean;
}

export const PosterContext = createContext<PosterCtx | null>(null);

export function usePosterCtx(): PosterCtx {
  const c = useContext(PosterContext);
  if (!c) throw new Error('PosterContext missing');
  return c;
}
