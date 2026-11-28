// Reference geometry of the bouquet (docs/SPEC.md §6–7), in scene units. The origin is the bottom
// of the paper; +y is up and +z points at the default camera (the front of the bouquet).
// The scene places flowers with stemPose() and draws the fallback paper from CONE; the Blender
// models are sized against the same numbers through assets/blender/bouquet-layout.json, which is
// generated from layoutReference() (`pnpm layout:export`).
//
// Pure maths with type-only imports (no three.js, no runtime imports), so the rules are
// unit-tested and Node can run this file directly for the export script.
import type { BouquetSize, SlotIndex, SmallPosition, Spot } from './slots';
import type { Vec3 } from './types';

export const STEM_RADIUS = 0.006;
/** Every flower head fits a sphere of this radius on its base (SPEC §7): at most 0.084 wide. */
export const HEAD_RADIUS = 0.042;
/** Tallest a flower head may be, from where it meets the stem to its top (SPEC §7). */
export const HEAD_HEIGHT = 0.1;
/**
 * Flower kinds whose head is drawn bigger than the guide above (× HEAD_RADIUS and × HEAD_HEIGHT),
 * by model file key (M6.5: the sunflower a little bigger than the rest, round 2; the lily, round 3).
 * The Blender build reads it from bouquet-layout.json and checks the bigger head still clears the
 * paper in every spot; nothing else in the scene changes.
 */
export const HEAD_SCALE: Readonly<Record<string, number>> = {
  sunflower: 1.15,
  lily: 1.1,
};
/** A flower's leaves stay within this distance under its head (lower ones would pierce the paper). */
export const LEAF_ZONE = 0.03;
/**
 * Where the leaves of a Blender flower model grow from, as shares of STEM_LENGTH (about the middle
 * of the stem, tulip-1/3). The procedural placeholders keep theirs within LEAF_ZONE.
 */
export const MODEL_LEAF_BASE = [0.4, 0.5] as const;
/** Every stem ends at least this far (along the stem) above the neck of the cone. */
const STEM_MARGIN = 0.01;

/** A corner of the paper's top edge: `angle` round the bouquet (0 = front), height `y`. */
export interface EdgePoint {
  angle: number;
  y: number;
}

/**
 * The paper's top edge (the rim of the mouth), straight lines with sharp corners all round:
 * - front: a V. From its lowest point `front`, each arm runs straight — as seen from the front —
 *   up to the side of the bouquet (angle −π/2 = the viewer's left, +π/2 = right) at height
 *   `sides.left` / `sides.right`;
 * - back: from side to side through `back` (angles past ±π/2, in any order), straight segments
 *   by angle — two points and a valley make the large wrap's M, one point the small wrap's.
 */
export interface MouthEdge {
  front: EdgePoint;
  sides: { left: number; right: number };
  back: readonly EdgePoint[];
}

export interface ConeShape {
  /** Lowest edge of the paper (the open tail under the bow). */
  bottomY: number;
  bottomRadius: number;
  /** Narrowest point of the cone, where the bow is tied. Stems all end above it. */
  neckY: number;
  neckRadius: number;
  /** Height where the mouth radii are measured (the cone's profile, not the edge). */
  mouthY: number;
  /** Mouth radii across (x) and front-to-back (z). */
  mouthRadiusX: number;
  mouthRadiusZ: number;
  /**
   * How much the paper keeps flaring above mouthY, across (x) and front-to-back (z), as a share
   * of its flare below (1 = the same cone, 0 = upright).
   */
  flareAbove: { x: number; z: number };
  /** Top edge of the paper: V in front, back higher (see MouthEdge). */
  edge: MouthEdge;
  /** Top of the paper behind the flowers (the backdrop), higher than every flower head. */
  backdropY: number;
}

/** Stems converge on the middle of the neck. */
export function gatherPoint(cone: ConeShape): Vec3 {
  return { x: 0, y: cone.neckY, z: 0 };
}

export const CONE: Readonly<Record<'large' | 'small', ConeShape>> = {
  // Large (4–6 stems, bouquet4.png): wide cone pinched at the neck; the front dips in a V so the
  // front and middle rows show whole, the back rises in an uneven M as the backdrop.
  large: {
    bottomY: 0,
    bottomRadius: 0.04,
    neckY: 0.1,
    neckRadius: 0.028,
    mouthY: 0.24,
    mouthRadiusX: 0.116,
    mouthRadiusZ: 0.105,
    // Upright at the sides (the paper just clears the outer heads), a little deeper front-to-back.
    flareAbove: { x: 0.03, z: 0.3 },
    edge: {
      front: { angle: 0.1, y: 0.2 },
      sides: { left: 0.285, right: 0.26 },
      back: [
        { angle: 1.95, y: 0.435 }, // right point, lower
        { angle: 2.85, y: 0.395 }, // the valley between
        { angle: -2.75, y: 0.45 }, // left point, higher
      ],
    },
    backdropY: 0.425,
  },
  // Small (1–3 stems): one sheet rolled into a narrow cone, steeply slanted mouth (the end of the
  // sheet folds up at the back into one point), bow about a third of the way up to the front of
  // the mouth, over a slim wrapped tail (tail-simple-*.png).
  small: {
    bottomY: 0,
    bottomRadius: 0.012,
    neckY: 0.08,
    neckRadius: 0.022,
    mouthY: 0.22,
    mouthRadiusX: 0.085,
    mouthRadiusZ: 0.07,
    flareAbove: { x: 0.4, z: 0.4 },
    edge: {
      front: { angle: 0, y: 0.22 },
      sides: { left: 0.29, right: 0.29 },
      back: [{ angle: Math.PI, y: 0.36 }],
    },
    backdropY: 0.36,
  },
};

/**
 * Where each flower head meets its stem (the head's base) in the large bouquet: 2-3-1, an upside
 * down triangle (M6.4) — two heads at the back, three across the middle (the middle one level with
 * its row or a little behind, never pushed up or forward), one in front, lowest. The front rows
 * sit a little inside the mouth, the back row inside the paper, so every head shows above the
 * paper by at most HEAD_HEIGHT.
 */
export const LARGE_HEADS: Readonly<Record<SlotIndex, Vec3>> = {
  0: { x: -0.031, y: 0.267, z: -0.037 },
  1: { x: 0.031, y: 0.267, z: -0.037 },
  2: { x: -0.043, y: 0.236, z: 0.026 },
  3: { x: 0, y: 0.23, z: 0 },
  4: { x: 0.043, y: 0.236, z: 0.026 },
  5: { x: 0, y: 0.207, z: 0.055 },
};

/** Head bases of the small bouquet, mirror-symmetric left/right. */
export const SMALL_HEADS: Readonly<Record<SmallPosition, Vec3>> = {
  center: { x: 0, y: 0.235, z: 0 },
  topLeft: { x: -0.04, y: 0.25, z: -0.01 },
  topRight: { x: 0.04, y: 0.25, z: -0.01 },
  bottom: { x: 0, y: 0.212, z: 0.03 },
};

/**
 * Spin of each flower round its own stem: small and mirrored, so repeated flowers do not look
 * stamped while flowers with a face (daisies) still face the front.
 */
const LARGE_SPIN: Readonly<Record<SlotIndex, number>> = {
  0: 0.25,
  1: -0.25,
  2: 0.3,
  3: 0,
  4: -0.3,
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

/** Radius of the inside of the paper at height `y`, in direction `angle`. */
export function innerRadiusAt(cone: ConeShape, y: number, angle: number): number {
  let rx: number;
  let rz: number;
  if (y <= cone.neckY) {
    const t = cone.neckY === cone.bottomY ? 1 : (y - cone.bottomY) / (cone.neckY - cone.bottomY);
    rx = rz = cone.bottomRadius + t * (cone.neckRadius - cone.bottomRadius);
  } else {
    const t = (y - cone.neckY) / (cone.mouthY - cone.neckY);
    // Above the mouth the paper flares more gently, each way at its own rate (flareAbove).
    const tx = t > 1 ? 1 + (t - 1) * cone.flareAbove.x : t;
    const tz = t > 1 ? 1 + (t - 1) * cone.flareAbove.z : t;
    rx = cone.neckRadius + tx * (cone.mouthRadiusX - cone.neckRadius);
    rz = cone.neckRadius + tz * (cone.mouthRadiusZ - cone.neckRadius);
  }
  return 1 / Math.hypot(Math.sin(angle) / rx, Math.cos(angle) / rz);
}

const HALF_PI = Math.PI / 2;

/** Angle in (−π, π]. */
function wrapAngle(angle: number): number {
  const a = ((((angle + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return a === -Math.PI ? Math.PI : a;
}

/** Where the paper at height `y`, direction `angle`, appears across a front view (its x). */
export function frontViewX(cone: ConeShape, angle: number, y: number): number {
  return innerRadiusAt(cone, y, angle) * Math.sin(angle);
}

/**
 * Height of the paper's top edge in direction `angle` (MouthEdge). In front, the height that
 * puts the paper's front-view x on the straight arm from the V's bottom to the side; the cone
 * widens a little with height, so this is solved by iteration (it settles in a few steps).
 */
export function mouthHeightAt(cone: ConeShape, angle: number): number {
  const { front, sides, back } = cone.edge;
  const a = wrapAngle(angle);
  if (Math.abs(a) <= HALF_PI) {
    const right = a >= front.angle;
    const sideY = right ? sides.right : sides.left;
    const x0 = frontViewX(cone, front.angle, front.y);
    const x1 = frontViewX(cone, right ? HALF_PI : -HALF_PI, sideY);
    let y = front.y;
    for (let i = 0; i < 24; i++) {
      y = front.y + ((frontViewX(cone, a, y) - x0) / (x1 - x0)) * (sideY - front.y);
    }
    return y;
  }
  // Behind the sides, angles unwrapped to (π/2, 3π/2): right side → back → left side.
  const unwrap = (t: number) => (t > 0 ? t : t + 2 * Math.PI);
  const points = [
    { angle: HALF_PI, y: sides.right },
    ...back.map((p) => ({ angle: unwrap(p.angle), y: p.y })).sort((p, q) => p.angle - q.angle),
    { angle: 3 * HALF_PI, y: sides.left },
  ];
  const x = unwrap(a);
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i]!;
    const q = points[i + 1]!;
    if (x >= p.angle && x <= q.angle)
      return p.y + ((q.y - p.y) * (x - p.angle)) / (q.angle - p.angle);
  }
  return sides.left;
}

/** Every corner of the edge: the V's bottom, both sides and the back points. */
export function edgeCorners(cone: ConeShape): EdgePoint[] {
  const { front, sides, back } = cone.edge;
  return [front, { angle: HALF_PI, y: sides.right }, ...back, { angle: -HALF_PI, y: sides.left }];
}

/** Lowest point of the edge (the bottom of the front V). */
export function mouthLowY(cone: ConeShape): number {
  return cone.edge.front.y;
}

// ---- The floor inside the cone (M6.4)

/**
 * The PaperInner floor inside the cone sits this share of the way from the bottom of the paper to
 * the back of the mouth: low enough that the flowers' leaves and the greenery show above it.
 */
export const FLOOR_SHARE = 1 / 3;

/** Height of the floor inside the cone of `size` (the wrap models build it here). */
export function floorY(size: BouquetSize): number {
  const cone = CONE[size];
  return cone.bottomY + FLOOR_SHARE * (mouthHeightAt(cone, Math.PI) - cone.bottomY);
}

// ---- Filler greenery (M6.4)
//
// Free decoration the scene adds by itself (not a product: no price, no stock, not saved): sprigs
// of eucalyptus, fern and dusty miller round the heads of every bouquet, plus 2–3 sprigs standing
// in for the head of each empty large slot. Like the stems, every sprig is aimed from the neck of
// the cone; the models (filler_<kind>.glb) are FILLER_LENGTH long from the bottom of the stem
// (origin) to the tip, their leaves within FILLER_RADIUS of the axis above FILLER_LEAF_START.
// Rules (bouquet-layout.test.ts): tips below the middle of the heads they stand beside or in
// front of (a sprig behind a head's centre may rise past it: it cannot cover that face), never
// over a face seen from the front, and inside the mouth, clear of the paper wall.

/** Bottom of the stem to the tip of a filler sprig (model units, scaled by FillerPose.scale). */
export const FILLER_LENGTH = 0.13;
/** The leaves of a sprig stay within this distance of its axis. */
export const FILLER_RADIUS = 0.024;
/** Leaves start this share of FILLER_LENGTH up the sprig; below it is bare stem. */
export const FILLER_LEAF_START = 0.3;
/** Below the paper's edge, the leaves stay this far inside the layout's wall (its creases). */
export const FILLER_WALL_MARGIN = 0.006;

/**
 * Where a sprig's tip goes; `spin` turns it round its own axis. `near` = the spots (spotKey) whose
 * flowers seed its look, so adding or removing a stem only changes the sprigs next to it.
 */
export interface FillerAnchor {
  id: string;
  tip: Vec3;
  spin: number;
  near: readonly string[];
  /**
   * Length × FILLER_LENGTH (default 1): a longer sprig from the same tip roots deeper and carries
   * its leaves lower, where its stem would otherwise show; its leaves reach FILLER_RADIUS × this.
   */
  scale?: number;
}

/**
 * Sprigs round the heads, always present: in the gaps at the sides, low at the arms of the front
 * V (under the middle-row heads) and behind the top row.
 */
export const FILLER_ANCHORS: Readonly<Record<BouquetSize, readonly FillerAnchor[]>> = {
  large: [
    // Low at the sides, over the arms of the V, beside the middle row.
    { id: 'left', tip: { x: -0.078, y: 0.268, z: 0.02 }, spin: 0.4, near: ['large-2', 'large-0'] },
    { id: 'right', tip: { x: 0.078, y: 0.265, z: 0.02 }, spin: -0.5, near: ['large-4', 'large-1'] },
    // In the front V, under the middle row's outer heads.
    {
      id: 'frontLeft',
      tip: { x: -0.042, y: 0.226, z: 0.052 },
      spin: 1.1,
      near: ['large-2', 'large-5'],
    },
    {
      id: 'frontRight',
      tip: { x: 0.042, y: 0.224, z: 0.05 },
      spin: -1.2,
      near: ['large-4', 'large-5'],
    },
    // Behind the back row, and up in the gap between its two heads.
    { id: 'backLeft', tip: { x: -0.058, y: 0.282, z: -0.058 }, spin: 2.2, near: ['large-0'] },
    { id: 'backRight', tip: { x: 0.058, y: 0.28, z: -0.058 }, spin: -2.3, near: ['large-1'] },
    {
      id: 'topGap',
      tip: { x: 0, y: 0.335, z: -0.052 },
      spin: 3.1,
      near: ['large-0', 'large-1', 'large-3'],
    },
  ],
  small: [
    // Up between the two top heads (behind them, over the bottom head), lower on that line, and
    // beside the bottom head: the narrow small wrap hides anything further out.
    {
      id: 'back',
      tip: { x: 0, y: 0.325, z: -0.035 },
      spin: 3,
      // Between two heads its stem shows down to the V: longer, so the leaves start inside it.
      scale: 1.45,
      near: ['small-topLeft', 'small-topRight', 'small-center'],
    },
    {
      id: 'frontLeft',
      tip: { x: -0.03, y: 0.236, z: 0.026 },
      spin: 1,
      near: ['small-bottom', 'small-topLeft'],
    },
    {
      id: 'frontRight',
      tip: { x: 0.03, y: 0.234, z: 0.026 },
      spin: -1,
      near: ['small-bottom', 'small-topRight'],
    },
    // Lower on the same centre line as `back`: leaves where its stem would show between two heads.
    {
      id: 'backLow',
      tip: { x: 0.012, y: 0.246, z: -0.018 },
      spin: 1.6,
      near: ['small-topLeft', 'small-topRight', 'small-center'],
    },
  ],
};

/**
 * Sprigs standing in for the head of an empty large slot (2–3 each), filling where the head would
 * show: below the middle of the heads beside them and never across a face. The back row stands
 * behind every other head, so its sprigs rise to about the top of the missing head.
 */
const at = (slot: SlotIndex, id: string, x: number, y: number, z: number, spin: number) => ({
  id: `slot${slot}-${id}`,
  tip: { x, y, z },
  spin,
  near: [`large-${slot}`],
});
export const EMPTY_SLOT_FILLERS: Readonly<Record<SlotIndex, readonly FillerAnchor[]>> = {
  0: [
    at(0, 'mid', -0.045, 0.348, -0.052, 0),
    at(0, 'out', -0.068, 0.33, -0.04, 0.9),
    at(0, 'in', -0.022, 0.334, -0.056, -0.9),
  ],
  1: [
    at(1, 'mid', 0.045, 0.345, -0.052, 0),
    at(1, 'out', 0.068, 0.328, -0.04, -0.9),
    at(1, 'in', 0.022, 0.332, -0.056, 0.9),
  ],
  2: [at(2, 'out', -0.07, 0.268, 0.026, 0.8), at(2, 'in', -0.036, 0.246, 0.034, -0.8)],
  3: [
    at(3, 'mid', 0, 0.288, -0.002, 0),
    at(3, 'left', -0.02, 0.27, 0.004, 0.9),
    at(3, 'right', 0.02, 0.268, 0.004, -0.9),
  ],
  4: [at(4, 'out', 0.07, 0.266, 0.026, -0.8), at(4, 'in', 0.036, 0.246, 0.034, 0.8)],
  // In front the middle sprig also hides the stems behind it.
  5: [
    at(5, 'mid', 0, 0.236, 0.062, 0),
    at(5, 'left', -0.022, 0.222, 0.058, 0.9),
    at(5, 'right', 0.022, 0.222, 0.058, -0.9),
  ],
};

export interface FillerPose {
  /** Bottom of the sprig's stem (the model origin). */
  bottom: Vec3;
  /** Unit vector from the bottom to the tip. */
  direction: Vec3;
  spin: number;
  /** Uniform scale of the model (1 = FILLER_LENGTH long). */
  scale: number;
}

/** A sprig aimed from the neck of the cone at `anchor.tip`, `scale` × FILLER_LENGTH long. */
export function fillerPose(
  size: BouquetSize,
  anchor: FillerAnchor,
  scale = anchor.scale ?? 1,
): FillerPose {
  const gather = gatherPoint(CONE[size]);
  const length = distance(anchor.tip, gather);
  const direction = {
    x: (anchor.tip.x - gather.x) / length,
    y: (anchor.tip.y - gather.y) / length,
    z: (anchor.tip.z - gather.z) / length,
  };
  const reach = FILLER_LENGTH * scale;
  return {
    bottom: {
      x: anchor.tip.x - direction.x * reach,
      y: anchor.tip.y - direction.y * reach,
      z: anchor.tip.z - direction.z * reach,
    },
    direction,
    spin: anchor.spin,
    scale,
  };
}

// ---- Reference for the Blender models (assets/blender/bouquet-layout.json)

const round = (n: number) => Math.round(n * 10000) / 10000;
const roundVec = (v: Vec3): Vec3 => ({ x: round(v.x), y: round(v.y), z: round(v.z) });

function edgeProfile(cone: ConeShape): [number, number][] {
  const angles = new Set<number>();
  for (let d = -178; d <= 180; d += 2) angles.add(round((d * Math.PI) / 180));
  for (const p of edgeCorners(cone)) angles.add(round(wrapAngle(p.angle)));
  return [...angles].sort((a, b) => a - b).map((a) => [a, round(mouthHeightAt(cone, a))]);
}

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
      radiusY: round(cone.mouthY),
      flareAbove: { x: round(cone.flareAbove.x), z: round(cone.flareAbove.z) },
      radiusX: round(cone.mouthRadiusX),
      radiusZ: round(cone.mouthRadiusZ),
      edge: {
        front: { angle: round(cone.edge.front.angle), y: round(cone.edge.front.y) },
        sides: { left: round(cone.edge.sides.left), right: round(cone.edge.sides.right) },
        back: cone.edge.back.map((p) => ({ angle: round(p.angle), y: round(p.y) })),
      },
      // mouthHeightAt() sampled every 2° plus at every corner, as [angle, y]: the models
      // interpolate these instead of re-deriving the rule.
      edgeProfile: edgeProfile(cone),
    },
    neck: { y: round(cone.neckY), radius: round(cone.neckRadius) },
    // The PaperInner floor inside the cone (FLOOR_SHARE of bottom → back of the mouth).
    floorY: round(floorY(size)),
    backdropY: round(cone.backdropY),
    bottom: { y: round(cone.bottomY), radius: round(cone.bottomRadius) },
    // Tips of the filler sprigs round the heads (FILLER_ANCHORS), as guides for the models.
    fillers: Object.fromEntries(
      FILLER_ANCHORS[size].map((anchor) => {
        const pose = fillerPose(size, anchor);
        return [
          anchor.id,
          {
            tip: roundVec(anchor.tip),
            stemBottom: roundVec(pose.bottom),
            spin: round(anchor.spin),
          },
        ];
      }),
    ),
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
      modelLeafBase: [...MODEL_LEAF_BASE],
      stemRadius: STEM_RADIUS,
      headScale: { ...HEAD_SCALE },
    },
    filler: {
      length: FILLER_LENGTH,
      radius: FILLER_RADIUS,
      leafStart: FILLER_LEAF_START,
    },
    large: sizeReference('large'),
    small: sizeReference('small'),
  };
}
