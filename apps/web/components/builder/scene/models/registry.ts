// Model registry: which 3D model a flower (and the bouquet wrap) uses. A flower whose modelKey has
// a Blender export loads /models/flower_<modelKey>.glb (SPEC §7 naming); any other flower gets a
// procedural low-poly placeholder shaped by its kind. The scene only talks to <FlowerModel>, so
// swapping placeholders for real models is a data change (AVAILABLE_MODELS), not a scene change.
import type { BouquetSize } from '@/lib/builder/slots';
import { AVAILABLE_MODELS, AVAILABLE_WRAP_MODELS } from './available-models';

export type ProceduralVariant =
  'rose' | 'peony' | 'tulip' | 'daisy' | 'lily' | 'hydrangea' | 'generic';

export type FlowerModelSource =
  { kind: 'gltf'; url: string } | { kind: 'procedural'; variant: ProceduralVariant };

const VARIANTS: readonly Exclude<ProceduralVariant, 'generic'>[] = [
  'hydrangea',
  'peony',
  'tulip',
  'daisy',
  'lily',
  'rose',
];

/** /models/filler_<kind>.glb: the filler greenery (lib/builder/fillers.ts). */
export function fillerModelUrl(kind: string): string {
  return `/models/filler_${kind}.glb`;
}

export function modelUrl(modelKey: string): string {
  return `/models/flower_${modelKey}.glb`;
}

/**
 * modelKeys that share another key's Blender model and differ only in colour (Petal is recoloured
 * from flower.colorHex), so one .glb serves both — never a copied file.
 */
export const FLOWER_MODEL_ALIASES: Readonly<Record<string, string>> = {
  tulip_white: 'tulip',
};

/** The model file key a flower uses: its alias target, or its own modelKey. */
export function modelFileKey(modelKey: string): string {
  return FLOWER_MODEL_ALIASES[modelKey] ?? modelKey;
}

/** e.g. `rose_red` → rose, `tulip_white` → tulip, `orchid` → generic. */
export function proceduralVariant(modelKey: string): ProceduralVariant {
  const parts = modelKey.split('_');
  return VARIANTS.find((variant) => parts.includes(variant)) ?? 'generic';
}

export function resolveFlowerModel(
  flower: { modelKey: string },
  available: ReadonlySet<string> = AVAILABLE_MODELS,
): FlowerModelSource {
  const key = modelFileKey(flower.modelKey);
  if (available.has(key)) return { kind: 'gltf', url: modelUrl(key) };
  return { kind: 'procedural', variant: proceduralVariant(flower.modelKey) };
}

export type WrapModelSource = { kind: 'gltf'; url: string } | { kind: 'procedural' };

export function wrapModelUrl(size: BouquetSize): string {
  return `/models/wrap_${size}.glb`;
}

/**
 * The paper + bow of a bouquet size: /models/wrap_<size>.glb once it exists, otherwise the
 * procedural wrap (scene/wrap). Same idea as the flowers: adding the file is a data change.
 */
export function resolveWrapModel(
  size: BouquetSize,
  available: ReadonlySet<BouquetSize> = AVAILABLE_WRAP_MODELS,
): WrapModelSource {
  return available.has(size) ? { kind: 'gltf', url: wrapModelUrl(size) } : { kind: 'procedural' };
}
