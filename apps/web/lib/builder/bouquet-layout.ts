// Reference geometry of the bouquet (docs/SPEC.md §6–7), in scene units. The origin is the bottom
// of the paper; +y is up and +z points at the default camera (the front of the bouquet).
// The scene draws the paper from CONE and places flowers with stemPose(); the Blender models are
// sized against the same numbers. Pure maths (no three.js) so the rules are unit-tested.
import type { SlotIndex, SmallPosition, Spot } from './slots';
import type { Vec3 } from './types';

/** Flower model convention (SPEC §7): origin at the bottom of the stem, stem ~0.35 long. */
export const STEM_LENGTH = 0.35;
export const STEM_RADIUS = 0.006;
/** Flower heads are ~0.08–0.12 wide (SPEC §7). */
export const HEAD_RADIUS = 0.05;

export interface ConeShape {
  /** Lowest edge of the paper (the end of the tail under the ribbon for the large wrap). */
  bottomY: number;
  bottomRadius: number;
  /** Narrowest point, where the ribbon is tied. */
  neckY: number;
  neckRadius: number;
  /** Height of the front edge of the mouth, where the mouth radii are measured. */
  mouthY: number;
  /** Mouth radii across (x) and front-to-back (z). */
  mouthRadiusX: number;
  mouthRadiusZ: number;
  /** The back edge is this much higher than the front (slanted mouth). */
  backLift: number;
  /** Height of the petal-like points above the edge (0 = a plain edge). */
  tipHeight: number;
  ribbonY: number;
  /** Stems converge towards this point inside the cone. */
  gather: Vec3;
}

export const CONE: Readonly<Record<'large' | 'small', ConeShape>> = {
  // Large (4–6 stems): wide triangular cone, pinched at the neck, short paper tail below the bow.
  large: {
    bottomY: 0,
    bottomRadius: 0.04,
    neckY: 0.1,
    neckRadius: 0.028,
    mouthY: 0.27,
    mouthRadiusX: 0.14,
    mouthRadiusZ: 0.105,
    backLift: 0.06,
    tipHeight: 0.03,
    ribbonY: 0.1,
    gather: { x: 0, y: 0.03, z: 0 },
  },
  // Small (1–3 stems): one sheet rolled into a narrow cone, slanted mouth, bow near the bottom.
  small: {
    bottomY: 0,
    bottomRadius: 0.012,
    neckY: 0,
    neckRadius: 0.012,
    mouthY: 0.26,
    mouthRadiusX: 0.075,
    mouthRadiusZ: 0.065,
    backLift: 0.06,
    tipHeight: 0,
    ribbonY: 0.055,
    gather: { x: 0, y: 0.02, z: 0 },
  },
};

/** Flower head centres of the large bouquet: a stepped triangle, top row at the back. */
export const LARGE_HEADS: Readonly<Record<SlotIndex, Vec3>> = {
  0: { x: -0.088, y: 0.46, z: -0.035 },
  1: { x: 0, y: 0.475, z: -0.045 },
  2: { x: 0.088, y: 0.46, z: -0.035 },
  3: { x: -0.048, y: 0.405, z: 0.018 },
  4: { x: 0.048, y: 0.405, z: 0.018 },
  5: { x: 0, y: 0.35, z: 0.065 },
};

export const SMALL_HEADS: Readonly<Record<SmallPosition, Vec3>> = {
  center: { x: 0, y: 0.4, z: 0.005 },
  topLeft: { x: -0.048, y: 0.41, z: -0.01 },
  topRight: { x: 0.048, y: 0.41, z: -0.01 },
  bottom: { x: 0, y: 0.355, z: 0.045 },
};

/** Spin of each flower round its own stem, so repeated flowers do not look stamped. */
const LARGE_SPIN: Readonly<Record<SlotIndex, number>> = {
  0: 0.4,
  1: 1.9,
  2: 3.1,
  3: 2.5,
  4: 0.9,
  5: 1.4,
};
const SMALL_SPIN: Readonly<Record<SmallPosition, number>> = {
  center: 0.7,
  topLeft: 2.2,
  topRight: 0.3,
  bottom: 1.6,
};

export function headPosition(spot: Spot): Vec3 {
  return spot.size === 'large' ? LARGE_HEADS[spot.slot] : SMALL_HEADS[spot.position];
}

export interface StemPose {
  /** Bottom of the stem (the model origin). */
  bottom: Vec3;
  head: Vec3;
  /** Unit vector from the bottom of the stem to the head. */
  direction: Vec3;
  /** Radians round the stem's own axis. */
  spin: number;
}

/** Where a flower in `spot` stands: aimed from the cone's gather point at its head position. */
export function stemPose(spot: Spot): StemPose {
  const head = headPosition(spot);
  const { gather } = CONE[spot.size];
  const dx = head.x - gather.x;
  const dy = head.y - gather.y;
  const dz = head.z - gather.z;
  const length = Math.hypot(dx, dy, dz);
  const direction = { x: dx / length, y: dy / length, z: dz / length };
  return {
    head,
    direction,
    bottom: {
      x: head.x - direction.x * STEM_LENGTH,
      y: head.y - direction.y * STEM_LENGTH,
      z: head.z - direction.z * STEM_LENGTH,
    },
    spin: spot.size === 'large' ? LARGE_SPIN[spot.slot] : SMALL_SPIN[spot.position],
  };
}

/** Angle round the bouquet: 0 = front (+z, facing the camera), π = back. */
export function angleOf(x: number, z: number): number {
  return Math.atan2(x, z);
}

const FLARE_ABOVE_MOUTH = 0.4;

/** Radius of the inside of the paper at height `y`, in direction `angle`. */
export function innerRadiusAt(cone: ConeShape, y: number, angle: number): number {
  let rx: number;
  let rz: number;
  if (y <= cone.neckY) {
    const t = cone.neckY === cone.bottomY ? 1 : (y - cone.bottomY) / (cone.neckY - cone.bottomY);
    rx = rz = cone.bottomRadius + t * (cone.neckRadius - cone.bottomRadius);
  } else {
    let t = (y - cone.neckY) / (cone.mouthY - cone.neckY);
    // Above the front edge (the taller back and the points) the paper flares more gently.
    if (t > 1) t = 1 + (t - 1) * FLARE_ABOVE_MOUTH;
    rx = cone.neckRadius + t * (cone.mouthRadiusX - cone.neckRadius);
    rz = cone.neckRadius + t * (cone.mouthRadiusZ - cone.neckRadius);
  }
  return 1 / Math.hypot(Math.sin(angle) / rx, Math.cos(angle) / rz);
}

/** Height of the paper edge (between the points) in direction `angle`: back higher than front. */
export function mouthHeightAt(cone: ConeShape, angle: number): number {
  return cone.mouthY + (cone.backLift * (1 - Math.cos(angle))) / 2;
}
