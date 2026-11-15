// Where a new stem lands (docs/SPEC.md §6, assumption A5): a random spot inside the bouquet zone —
// an ellipse across the mouth of the paper cone — at least MIN_STEM_SPACING from the other stems,
// retried up to PLACEMENT_ATTEMPTS times. The random source is injected (seeded in the store), so
// placement is deterministic and testable.
import type { BouquetStem, Vec3 } from './types';

/** A function returning numbers in [0, 1). */
export type Rng = () => number;

/** mulberry32 — tiny seeded PRNG, good enough for scattering six stems. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Bouquet zone in scene units. Stem positions are the bottom of the stem, inside the cone; the
 * heads (~0.35 above, SPEC §7) poke out of the opening. Shared with the 3D scene.
 */
export const BOUQUET_ZONE = {
  /** Ellipse radii across (x) and front-to-back (z). */
  radiusX: 0.1,
  radiusZ: 0.065,
  /** Height of a stem's bottom; heads vary a little for a natural silhouette. */
  baseY: 0.1,
  minY: 0.08,
  maxY: 0.17,
  /** Outer stems lean outwards by this many radians per unit of distance from the centre. */
  fanTilt: 2.2,
} as const;

export const MIN_STEM_SPACING = 0.05;
export const PLACEMENT_ATTEMPTS = 20;

function inEllipse(x: number, z: number): { x: number; z: number } {
  const { radiusX, radiusZ } = BOUQUET_ZONE;
  const d = Math.hypot(x / radiusX, z / radiusZ);
  return d <= 1 ? { x, z } : { x: x / d, z: z / d };
}

function randomPointInEllipse(rng: Rng): { x: number; z: number } {
  // sqrt for an even spread over the area rather than bunching at the centre.
  const r = Math.sqrt(rng());
  const a = rng() * Math.PI * 2;
  return { x: Math.cos(a) * r * BOUQUET_ZONE.radiusX, z: Math.sin(a) * r * BOUQUET_ZONE.radiusZ };
}

function nearestDistance(point: { x: number; z: number }, stems: readonly BouquetStem[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const stem of stems) {
    best = Math.min(best, Math.hypot(stem.position.x - point.x, stem.position.z - point.z));
  }
  return best;
}

/** Outward lean for a stem at (x, z), so the bouquet fans open from the cone. */
export function fanRotation(x: number, z: number, spin = 0): Vec3 {
  const { fanTilt } = BOUQUET_ZONE;
  return { x: z * fanTilt, y: spin, z: -x * fanTilt };
}

export interface Placement {
  position: Vec3;
  rotation: Vec3;
}

/**
 * Picks a spot for a new stem. Falls back to the candidate farthest from every other stem when
 * no candidate keeps MIN_STEM_SPACING (the zone is crowded).
 */
export function pickStemPlacement(existing: readonly BouquetStem[], rng: Rng): Placement {
  let best = randomPointInEllipse(rng);
  let bestDistance = nearestDistance(best, existing);
  for (let i = 1; i < PLACEMENT_ATTEMPTS && bestDistance < MIN_STEM_SPACING; i++) {
    const candidate = randomPointInEllipse(rng);
    const distance = nearestDistance(candidate, existing);
    if (distance > bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  const { baseY, maxY } = BOUQUET_ZONE;
  const y = baseY + rng() * (maxY - baseY) * 0.6;
  const jitter = (rng() - 0.5) * 0.12;
  const rotation = fanRotation(best.x, best.z, rng() * Math.PI * 2);
  return {
    position: { x: best.x, y, z: best.z },
    rotation: { ...rotation, x: rotation.x + jitter, z: rotation.z - jitter },
  };
}

/** Keeps a dragged stem inside the bouquet zone. */
export function clampToZone(position: Vec3): Vec3 {
  const { x, z } = inEllipse(position.x, position.z);
  const y = Math.min(BOUQUET_ZONE.maxY, Math.max(BOUQUET_ZONE.minY, position.y));
  return { x, y, z };
}
