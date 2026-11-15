// Bouquet pricing. Source: docs/SPEC.md §4.
// total = Σ(pricePerStem) + paper + ribbon + arrangement fee + delivery fee
// All amounts are integer satang (100 THB = 10000). The web uses this for display only;
// the api recomputes it at checkout and its result is authoritative.

import { ARRANGEMENT_FEE_SATANG, MAX_STEMS_PER_BOUQUET } from './constants';

export interface BouquetPriceInput {
  /** Unit price of every stem in the bouquet, one entry per stem (duplicates allowed). */
  stemPricesSatang: readonly number[];
  paperPriceSatang: number;
  ribbonPriceSatang: number;
  deliveryFeeSatang: number;
}

/** Same shape as `orders.pricing`. */
export interface PricingBreakdown {
  stemsSatang: number;
  paperSatang: number;
  ribbonSatang: number;
  arrangementSatang: number;
  deliverySatang: number;
  totalSatang: number;
}

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingError';
  }
}

function assertSatang(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new PricingError(
      `${field} must be a non-negative integer amount of satang, got ${value}`,
    );
  }
}

function addSatang(a: number, b: number): number {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) {
    throw new PricingError('Price total exceeds the safe integer range');
  }
  return sum;
}

export function calculateBouquetPrice(input: BouquetPriceInput): PricingBreakdown {
  const { stemPricesSatang, paperPriceSatang, ribbonPriceSatang, deliveryFeeSatang } = input;

  if (stemPricesSatang.length === 0) {
    throw new PricingError('A bouquet needs at least one stem');
  }
  if (stemPricesSatang.length > MAX_STEMS_PER_BOUQUET) {
    throw new PricingError(
      `A bouquet can have at most ${MAX_STEMS_PER_BOUQUET} stems, got ${stemPricesSatang.length}`,
    );
  }

  stemPricesSatang.forEach((price, i) => assertSatang(price, `stemPricesSatang[${i}]`));
  assertSatang(paperPriceSatang, 'paperPriceSatang');
  assertSatang(ribbonPriceSatang, 'ribbonPriceSatang');
  assertSatang(deliveryFeeSatang, 'deliveryFeeSatang');

  const stemsSatang = stemPricesSatang.reduce(addSatang, 0);
  const totalSatang = [
    paperPriceSatang,
    ribbonPriceSatang,
    ARRANGEMENT_FEE_SATANG,
    deliveryFeeSatang,
  ].reduce(addSatang, stemsSatang);

  return {
    stemsSatang,
    paperSatang: paperPriceSatang,
    ribbonSatang: ribbonPriceSatang,
    arrangementSatang: ARRANGEMENT_FEE_SATANG,
    deliverySatang: deliveryFeeSatang,
    totalSatang,
  };
}

/** Anything priced per stem — a `Flower` or `CatalogFlower`. */
export interface PricedStem {
  pricePerStemSatang: number;
}

/** Anything with a flat price — an `Option` / `CatalogOption` (paper or ribbon). */
export interface PricedOption {
  priceSatang: number;
}

/** Anything with a delivery fee — a `DeliveryZone` / `CatalogDeliveryZone`. */
export interface PricedDeliveryZone {
  feeSatang: number;
}

export interface BouquetSelection {
  /** One entry per stem in the bouquet (repeat a flower for several stems). */
  stems: readonly PricedStem[];
  paper: PricedOption;
  ribbon: PricedOption;
  /** The zone of the delivery address's province. */
  deliveryZone: PricedDeliveryZone;
}

/**
 * docs/SPEC.md §4 from catalog entities:
 * Σ(flower.pricePerStemSatang) + paper.priceSatang + ribbon.priceSatang + 100฿ + deliveryZone.feeSatang
 */
export function priceBouquet(selection: BouquetSelection): PricingBreakdown {
  return calculateBouquetPrice({
    stemPricesSatang: selection.stems.map((stem) => stem.pricePerStemSatang),
    paperPriceSatang: selection.paper.priceSatang,
    ribbonPriceSatang: selection.ribbon.priceSatang,
    deliveryFeeSatang: selection.deliveryZone.feeSatang,
  });
}
