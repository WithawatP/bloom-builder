// Which Blender exports exist in apps/web/public/models (docs/SPEC.md §7). The Blender export
// script adds a key here when it writes the .glb, and the scene picks the file up without other
// code changes; anything missing uses its procedural fallback.
import type { FillerKind } from '@/lib/builder/fillers';
import type { BouquetSize } from '@/lib/builder/slots';

/** modelKeys with a /models/flower_<modelKey>.glb (aliases in registry.ts share them). */
export const AVAILABLE_MODELS: ReadonlySet<string> = new Set<string>(['tulip']);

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
