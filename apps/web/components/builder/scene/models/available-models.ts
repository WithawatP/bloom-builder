// Which Blender exports exist in apps/web/public/models (docs/SPEC.md §7). The Blender export
// script adds a key here when it writes the .glb, and the scene picks the file up without other
// code changes; anything missing uses its procedural fallback.
import type { FillerKind } from '@/lib/builder/fillers';
import type { BouquetSize } from '@/lib/builder/slots';

/**
 * Flower models and their version: /models/flower_<modelKey>.v<version>.glb (M6.5). The version is
 * in the file name so a changed model gets a new URL and no browser keeps the old one after a
 * deploy: bump it here and in assets/blender/scripts/build_flower.py VERSIONS together.
 * Colour variants share these through FLOWER_MODEL_ALIASES (registry.ts).
 */
export const FLOWER_MODEL_VERSIONS: Readonly<Record<string, number>> = {
  tulip: 1,
  rose: 1,
  peony: 1,
  daisy: 1,
  hydrangea: 1,
  lily: 1,
  sunflower: 1,
  carnation: 1,
  gypsophila: 1,
};

/** modelKeys with a Blender model (aliases in registry.ts share them). */
export const AVAILABLE_MODELS: ReadonlySet<string> = new Set<string>(
  Object.keys(FLOWER_MODEL_VERSIONS),
);

/** Bouquet sizes with a /models/wrap_<size>.glb (paper + bow). */
export const AVAILABLE_WRAP_MODELS: ReadonlySet<BouquetSize> = new Set<BouquetSize>([
  'large',
  'small',
]);

/** Filler greenery with a /models/filler_<kind>.glb (M6.4). */
export const AVAILABLE_FILLER_MODELS: ReadonlySet<FillerKind> = new Set<FillerKind>([
  'eucalyptus',
  'fern',
  'dustymiller',
]);
