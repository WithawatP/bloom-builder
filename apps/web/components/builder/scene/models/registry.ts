// Model registry: which 3D model a flower uses. A flower whose modelKey has a Blender export loads
// /models/flower_<modelKey>.glb (SPEC §7 naming); any other flower gets a procedural low-poly
// placeholder shaped by its kind. The scene only talks to <FlowerModel>, so swapping placeholders
// for real models is a data change (AVAILABLE_MODELS), not a scene change.
import { AVAILABLE_MODELS } from './available-models';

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

export function modelUrl(modelKey: string): string {
  return `/models/flower_${modelKey}.glb`;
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
  if (available.has(flower.modelKey)) return { kind: 'gltf', url: modelUrl(flower.modelKey) };
  return { kind: 'procedural', variant: proceduralVariant(flower.modelKey) };
}
