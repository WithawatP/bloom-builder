// Bouquet state shared by the store, the panel and the 3D scene.
// A stem's transform has the same shape as `presets.stems` / `orders.stems` in docs/SPEC.md §2, so
// the bouquet can later be saved as a preset or sent to checkout as-is.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** three.js Euler order for `BouquetStem.rotation` (keep it when saving/restoring transforms). */
export const STEM_EULER_ORDER = 'XZY' as const;

export interface BouquetStem {
  /** Client-side id (stable while the stem is in the bouquet). */
  id: string;
  flowerId: string;
  /** Scene units; the origin of a flower model is the bottom of its stem (SPEC §7). */
  position: Vec3;
  /**
   * Euler angles in radians, applied in STEM_EULER_ORDER: spin round the stem's own axis (y)
   * first, then the outward lean (z, x).
   */
  rotation: Vec3;
  scale: number;
}

/** What the rules need to know about a flower. `CatalogFlower` satisfies it. */
export interface StockedFlower {
  id: string;
  sellableStock: number;
}

export type BuilderCategory = 'flowers' | 'papers' | 'ribbons' | 'presets';
