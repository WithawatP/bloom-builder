// Preview price on the builder (display only — the api recomputes it at checkout, CLAUDE.md rule 2).
// It calls the shared pricing function; the formula is never repeated here.
import {
  calculateBouquetPrice,
  type PricedOption,
  type PricedStem,
  type PricingBreakdown,
} from '@bloom-builder/shared';
import type { BouquetStem } from './types';

export interface PreviewPriceInput {
  stems: readonly BouquetStem[];
  flowersById: ReadonlyMap<string, PricedStem>;
  paper: PricedOption | null | undefined;
  ribbon: PricedOption | null | undefined;
}

/**
 * Stems + paper + ribbon + arrangement fee. The delivery fee is 0 here because the address (and so
 * the zone) is only chosen at checkout. Returns null while the bouquet is not priceable yet (no
 * stems, or the paper/ribbon/flower is missing from the catalog).
 */
export function previewPrice({
  stems,
  flowersById,
  paper,
  ribbon,
}: PreviewPriceInput): PricingBreakdown | null {
  if (stems.length === 0 || !paper || !ribbon) return null;
  const stemPricesSatang: number[] = [];
  for (const stem of stems) {
    const flower = flowersById.get(stem.flowerId);
    if (!flower) return null;
    stemPricesSatang.push(flower.pricePerStemSatang);
  }
  return calculateBouquetPrice({
    stemPricesSatang,
    paperPriceSatang: paper.priceSatang,
    ribbonPriceSatang: ribbon.priceSatang,
    deliveryFeeSatang: 0,
  });
}
