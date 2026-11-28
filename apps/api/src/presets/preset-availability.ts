// A preset against today's catalog (docs/SPEC.md §6 "Preset"): what loading it into the builder
// would give. Pure, so the rules are unit-tested; PresetsService feeds it from the database.
import {
  calculateBouquetPrice,
  type LocalizedText,
  type PresetAvailability,
  type PresetFlowerIssue,
  type PresetOptionIssue,
} from '@bloom-builder/shared';

export interface FlowerFacts {
  name: LocalizedText;
  pricePerStemSatang: number;
  /** Active and not soft-deleted. */
  sold: boolean;
  /** Sellable stems for the catalog's stock date (0 when not sold). */
  sellableStock: number;
}

export interface OptionFacts {
  name: LocalizedText;
  priceSatang: number;
  /** Active and of the right type. */
  sold: boolean;
}

export interface AvailabilityInput {
  stems: readonly { flowerId: string }[];
  paperId: string;
  ribbonId: string;
  flowers: ReadonlyMap<string, FlowerFacts>;
  options: ReadonlyMap<string, OptionFacts>;
  /** What the builder falls back to for a discontinued paper/ribbon: the first one on sale. */
  defaultPaper: OptionFacts | null;
  defaultRibbon: OptionFacts | null;
}

function optionIssue(id: string, facts: OptionFacts | undefined): PresetOptionIssue | null {
  if (facts?.sold) return null;
  return { optionId: id, name: facts?.name ?? null };
}

export function presetAvailability(input: AvailabilityInput): PresetAvailability {
  // Stems per flower, in the order they first appear.
  const needed = new Map<string, number>();
  for (const stem of input.stems) needed.set(stem.flowerId, (needed.get(stem.flowerId) ?? 0) + 1);

  const soldOutFlowers: PresetFlowerIssue[] = [];
  const loadedPrices: number[] = [];
  for (const [flowerId, count] of needed) {
    const flower = input.flowers.get(flowerId);
    const available = flower?.sold ? flower.sellableStock : 0;
    const loads = Math.min(count, available);
    for (let i = 0; i < loads; i++) loadedPrices.push(flower!.pricePerStemSatang);
    if (loads < count) {
      soldOutFlowers.push({
        flowerId,
        reason: flower?.sold ? 'sold_out' : 'discontinued',
        name: flower?.name ?? null,
        needed: count,
        available,
      });
    }
  }

  const paper = optionIssue(input.paperId, input.options.get(input.paperId));
  const ribbon = optionIssue(input.ribbonId, input.options.get(input.ribbonId));
  const paperPrice = paper
    ? input.defaultPaper?.priceSatang
    : input.options.get(input.paperId)!.priceSatang;
  const ribbonPrice = ribbon
    ? input.defaultRibbon?.priceSatang
    : input.options.get(input.ribbonId)!.priceSatang;

  const priceSatang =
    loadedPrices.length > 0 && paperPrice !== undefined && ribbonPrice !== undefined
      ? calculateBouquetPrice({
          stemPricesSatang: loadedPrices,
          paperPriceSatang: paperPrice,
          ribbonPriceSatang: ribbonPrice,
          deliveryFeeSatang: 0,
        }).totalSatang
      : null;

  return {
    status: soldOutFlowers.length > 0 ? 'sold_out' : paper || ribbon ? 'discontinued' : 'ok',
    soldOutFlowers,
    paper,
    ribbon,
    priceSatang,
  };
}
