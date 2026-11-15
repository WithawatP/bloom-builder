// Bouquet limits (CLAUDE.md rule 4): at most MAX_STEMS_PER_BOUQUET stems, one paper, one ribbon.
// Paper and ribbon are single-choice (picking another replaces the current one), so only stems
// can hit a limit.
import { MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import type { BouquetStem, StockedFlower } from './types';

export type AddStemBlock = 'sold_out' | 'bouquet_full' | 'not_enough_stock';

export type AddStemCheck = { ok: true } | { ok: false; reason: AddStemBlock };

export function countStems(stems: readonly BouquetStem[], flowerId: string): number {
  return stems.reduce((n, stem) => (stem.flowerId === flowerId ? n + 1 : n), 0);
}

/**
 * Can one more stem of `flower` go into the bouquet? Stock is the catalog estimate (lots fresh
 * until tomorrow); checkout re-checks it against the real delivery date.
 */
export function canAddStem(stems: readonly BouquetStem[], flower: StockedFlower): AddStemCheck {
  if (flower.sellableStock <= 0) return { ok: false, reason: 'sold_out' };
  if (stems.length >= MAX_STEMS_PER_BOUQUET) return { ok: false, reason: 'bouquet_full' };
  if (countStems(stems, flower.id) >= flower.sellableStock) {
    return { ok: false, reason: 'not_enough_stock' };
  }
  return { ok: true };
}
