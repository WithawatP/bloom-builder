// What a flower tile shows about stock (docs/SPEC.md §3 "Sold Out", DESIGN.md §6 Flower tile).
import type { StockedFlower } from './types';

export interface TileStock {
  /** Sellable stock is 0: greyed out, "หมดชั่วคราว", cannot be tapped. */
  soldOut: boolean;
  /** Stems of this flower already in the bouquet. */
  inBouquet: number;
  /** Stems still available to add. */
  remaining: number;
  /**
   * The bouquet already uses every sellable stem: show "เหลือ n" (n = sellable stock) instead of
   * the price.
   */
  showRemaining: boolean;
}

export function tileStock(flower: StockedFlower, inBouquet: number): TileStock {
  const stock = Math.max(0, flower.sellableStock);
  const soldOut = stock === 0;
  const remaining = Math.max(0, stock - inBouquet);
  return {
    soldOut,
    inBouquet,
    remaining,
    showRemaining: !soldOut && inBouquet > 0 && remaining === 0,
  };
}
