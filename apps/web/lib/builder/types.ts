// Bouquet state shared by the store, the panel and the 3D scene.
// A stem has the same shape as `presets.stems` / `orders.stems` in docs/SPEC.md §2
// (`{ flowerId, slot }`), so the bouquet can later be saved as a preset or sent to checkout as-is.
import type { SlotIndex } from './slots';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BouquetStem {
  /** Client-side id (stable while the stem is in the bouquet). */
  id: string;
  flowerId: string;
  /** Slot of the large bouquet (slots.ts). Small bouquets derive their layout from it. */
  slot: SlotIndex;
}

/** What the rules need to know about a flower. `CatalogFlower` satisfies it. */
export interface StockedFlower {
  id: string;
  sellableStock: number;
}

export type BuilderCategory = 'flowers' | 'papers' | 'ribbons' | 'presets';
