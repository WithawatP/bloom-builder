// Reference geometry of the bouquet (docs/SPEC.md §6–7), in scene units. The origin is the bottom
// of the paper; +y is up and +z points at the default camera (the front of the bouquet).
// The scene places flowers with stemPose() and draws the fallback paper from CONE; the Blender
// models are sized against the same numbers through assets/blender/bouquet-layout.json, which is
// generated from layoutReference() (`pnpm layout:export`).
//
// Pure maths with type-only imports (no three.js, no runtime imports), so the rules are
// unit-tested and Node can run this file directly for the export script.
import type { SlotIndex, SmallPosition, Spot } from './slots';
import type { Vec3 } from './types';

export const STEM_RADIUS = 0.006;
/** Flower heads are ~0.08–0.12 wide (SPEC §7). */
export const HEAD_RADIUS = 0.05;
/** Tallest a flower head may be, from where it meets the stem to its top (SPEC §7). */
export const HEAD_HEIGHT = 0.1;
/** A flower's leaves stay within this distance under its head (lower ones would pierce the paper). */
export const LEAF_ZONE = 0.03;
/** Every stem ends at least this far (along the stem) above the neck of the cone. */
const STEM_MARGIN = 0.01;

export interface ConeShape {
  /** Lowest edge of the paper (the closed tail under the bow). */
  bottomY: number;
  bottomRadius: number;
  /** Narrowest point of the cone, where the bow is tied. Stems all end above it. */
  neckY: number;
  neckRadius: number;
  /** Height of the front edge of the mouth, where the mouth radii are measured. */
  mouthY: number;
  /** Mouth radii across (x) and front-to-back (z). */
  mouthRadiusX: number;
  mouthRadiusZ: number;
  /** The back edge of the mouth is this much higher than the front (slanted mouth). */
  backLift: number;
  /** Top of the paper behind the flowers (the backdrop), higher than every flower head. */
  backdropY: number;
  /** Height of the petal-like points above the edge (0 = a plain edge). */
  tipHeight: number;
}

/** Stems converge on the middle of the neck. */
export function gatherPoint(cone: ConeShape): Vec3 {
  return { x: 0, y: cone.neckY, z: 0 };
}

export const CONE: Readonly<Record<'large' | 'small', ConeShape>> = {
  // Large (4–6 stems): wide triangular cone pinched at the neck, a tall back sheet as backdrop.
  large: {
    bottomY: 0,
    bottomRadius: 0.04,
    neckY: 0.1,
    neckRadius: 0.028,
    mouthY: 0.24,
    mouthRadiusX: 0.14,
    mouthRadiusZ: 0.105,
    backLift: 0.09,
    backdropY: 0.44,
    tipHeight: 0.03,
  },
  // Small (1–3 stems): one sheet rolled into a narrow cone, steeply slanted mouth (the end of the
  // sheet folds up at the back), bow near the bottom.
  small: {
    bottomY: 0,
    bottomRadius: 0.012,
    neckY: 0.055,
    neckRadius: 0.03,
    mouthY: 0.22,
    mouthRadiusX: 0.085,
    mouthRadiusZ: 0.07,
    backLift: 0.14,
    backdropY: 0.36,
    tipHeight: 0,
  },
};

/**
 * Where each flower head meets its stem (the head's base) in the large bouquet: a stepped
 * triangle with the top row at the back. The front rows sit a little inside the mouth, the top row
 * at the paper edge, so every head shows above the paper by at most HEAD_HEIGHT.
 */
export const LARGE_HEADS: Readonly<Record<SlotIndex, Vec3>> = {
  0: { x: -0.08, y: 0.297, z: -0.035 },
  1: { x: 0, y: 0.322, z: -0.045 },
  2: { x: 0.08, y: 0.297, z: -0.035 },
  3: { x: -0.05, y: 0.262, z: 0.015 },
  4: { x: 0.05, y: 0.262, z: 0.015 },
  5: { x: 0, y: 0.228, z: 0.06 },
};

/** Head bases of the small bouquet, mirror-symmetric left/right. */
export const SMALL_HEADS: Readonly<Record<SmallPosition, Vec3>> = {
  center: { x: 0, y: 0.218, z: 0 },
  topLeft: { x: -0.04, y: 0.25, z: -0.01 },
  topRight: { x: 0.04, y: 0.25, z: -0.01 },
  bottom: { x: 0, y: 0.212, z: 0.035 },
};

/**
 * Spin of each flower round its own stem: small and mirrored, so repeated flowers do not look
 * stamped while flowers with a face (daisies) still face the front.
 */
const LARGE_SPIN: Readonly<Record<SlotIndex, number>> = {
  0: 0.3,
  1: 0,
  2: -0.3,
  3: 0.2,
  4: -0.2,
  5: 0,
};
const SMALL_SPIN: Readonly<Record<SmallPosition, number>> = {
  center: 0,
  topLeft: 0.25,
  topRight: -0.25,
  bottom: 0,
};

const LARGE_SLOTS = Object.keys(LARGE_HEADS).map(Number) as SlotIndex[];
const SMALL_POSITIONS = Object.keys(SMALL_HEADS) as SmallPosition[];

/** Every spot of both bouquet sizes. */
export const ALL_SPOTS: readonly Spot[] = [
  ...LARGE_SLOTS.map((slot): Spot => ({ size: 'large', slot })),
  ...SMALL_POSITIONS.map((position): Spot => ({ size: 'small', position })),
];

export function headPosition(spot: Spot): Vec3 {
  return spot.size === 'large' ? LARGE_HEADS[spot.slot] : SMALL_HEADS[spot.position];
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * One stem length for every flower model (SPEC §7): the shortest neck-to-head distance of all
 * spots, less a margin, rounded down to 0.005 — so every stem ends inside the cone above the neck.
 */
export const STEM_LENGTH =
  Math.floor(
    (Math.min(
      ...ALL_SPOTS.map((spot) => distance(gatherPoint(CONE[spot.size]), headPosition(spot))),
    ) -
      STEM_MARGIN) /
      0.005,
  ) * 0.005;

export interface StemPose {
  /** Bottom of the stem (the model origin). */
  bottom: Vec3;
  /** Base of the head (the model's y = STEM_LENGTH). */
  head: Vec3;
  /** Unit vector from the bottom of the stem to the head. */
  direction: Vec3;
  /** Radians round the stem's own axis. */
  spin: number;
}

/** Where a flower in `spot` stands: aimed from the cone's neck at its head position. */
export function stemPose(spot: Spot): StemPose {
  const head = headPosition(spot);
  const gather = gatherPoint(CONE[spot.size]);
  const length = distance(head, gather);
  const direction = {
    x: (head.x - gather.x) / length,
    y: (head.y - gather.y) / length,
    z: (head.z - gather.z) / length,
  };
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

/** Middle of the head in `spot` (the point a drag aims at). */
export function headCentre(spot: Spot): Vec3 {
  const { head, direction } = stemPose(spot);
  const h = HEAD_HEIGHT / 2;
  return { x: head.x + direction.x * h, y: head.y + direction.y * h, z: head.z + direction.z * h };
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

/** Height of the mouth edge (between the points) in direction `angle`: back higher than front. */
export function mouthHeightAt(cone: ConeShape, angle: number): number {
  return cone.mouthY + (cone.backLift * (1 - Math.cos(angle))) / 2;
}

// ---- Reference for the Blender models (assets/blender/bouquet-layout.json)

const round = (n: number) => Math.round(n * 10000) / 10000;
const roundVec = (v: Vec3): Vec3 => ({ x: round(v.x), y: round(v.y), z: round(v.z) });

function sizeReference(size: 'large' | 'small') {
  const cone = CONE[size];
  const heads = ALL_SPOTS.filter((spot) => spot.size === size).map((spot) => {
    const pose = stemPose(spot);
    return [
      spot.size === 'large' ? `slot${spot.slot}` : spot.position,
      {
        headBase: roundVec(pose.head),
        stemBottom: roundVec(pose.bottom),
        stemDirection: roundVec(pose.direction),
        spin: round(pose.spin),
      },
    ] as const;
  });
  return {
    heads: Object.fromEntries(heads),
    mouth: {
      frontY: round(mouthHeightAt(cone, 0)),
      backY: round(mouthHeightAt(cone, Math.PI)),
      radiusX: round(cone.mouthRadiusX),
      radiusZ: round(cone.mouthRadiusZ),
    },
    neck: { y: round(cone.neckY), radius: round(cone.neckRadius) },
    backdropY: round(cone.backdropY),
    bottom: { y: round(cone.bottomY), radius: round(cone.bottomRadius) },
  };
}

/**
 * Every size the Blender models are built against, rounded to 0.1 mm of scene units. Written to
 * assets/blender/bouquet-layout.json by `pnpm layout:export`; a test keeps the two in sync.
 */
export function layoutReference() {
  return {
    generatedFrom: 'apps/web/lib/builder/bouquet-layout.ts (pnpm layout:export) - do not edit',
    units: 'scene units, the same as the web scene',
    axes: 'Y-up; +Z is the front of the bouquet (towards the default camera)',
    origin: {
      wrap: 'bottom of the bouquet (the end of the paper tail)',
      flower: 'bottom of the stem; the head starts at y = stemLength',
    },
    flower: {
      stemLength: round(STEM_LENGTH),
      headHeight: HEAD_HEIGHT,
      headRadius: HEAD_RADIUS,
      leafZone: LEAF_ZONE,
    },
    large: sizeReference('large'),
    small: sizeReference('small'),
  };
}
