// The curly arrow of the desktop hero (#11, DESIGN.md §8–9, round 3: docs/design/refs/
// hero-arrow-sketch-2.png): from the right of the "continue from this bouquet" button it dips a
// little below the button, curves up to the right into one round loop (anticlockwise, the way out
// crossing the way in), leaves the loop at its bottom, sweeps up in a vertical S and ends in an open
// V at the flowers on top of the bouquet. Smooth cubic Béziers and circle arcs, tangent at every
// join: no corners, no hand-drawn wobble. Pure geometry (no DOM), unit-tested;
// components/shop/home/HeroArrow.tsx measures the page, draws and animates.

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where everything goes: the start (right of the button), the dip, the loop (a circle), the S's
 * upright, the tip. `scale` is the size of the whole drawing against its full size (it shrinks as a
 * whole when the space is narrow, never squashed one way).
 */
export interface ArrowPlan {
  start: Point;
  dip: Point;
  loop: { cx: number; cy: number; r: number };
  /** The x of the S's upright part. */
  riseX: number;
  tip: Point;
  scale: number;
}

export interface CurlyArrow {
  /** The line, as an SVG path of cubic Béziers (`M … C …`), in the same pixels as the plan. */
  line: string;
  /** Points along the line about every 3px, for hit checks. */
  points: Point[];
  /** Where it ends. */
  tip: Point;
  /** The way the tip points, in degrees (0 = right, 90 = down, as SVG `rotate`). */
  angle: number;
  /** How big the arrowhead is drawn (1 = `ARROW_HEAD` as is). */
  headScale: number;
}

/** The loop's radius at full size, against the button's height. */
const LOOP_R = 0.8;
/**
 * Across, in loop radii at full size: start → dip, dip → loop centre, loop centre → the S's upright,
 * upright → tip (the sketch's rhythm). They add up to `SPAN`.
 */
const TO_DIP = 1.35;
const TO_LOOP = 2.4;
const TO_RISE = 2.5;
const TO_TIP = 1.65;
const SPAN = TO_DIP + TO_LOOP + TO_RISE + TO_TIP;
/** The loop centre sits this many radii above the start (about the lead's level). */
const LOOP_UP = 1.75;
/** How tall the S is (loop bottom → tip), in radii: stretched no further than `S_MAX`. */
const S_MIN = 2.6;
const S_MAX = 4;
/** The line comes into the loop here (degrees, anticlockwise from its right side; below right). */
const JOIN_DEG = -50;
/** It leaves the button heading this far down (degrees) and arrives at the tip this far up. */
const LEAVE_DEG = 32;
const ARRIVE_DEG = -6;
/** Biggest and smallest the drawing gets against its full size. */
const MAX_SCALE = 1.1;
const MIN_SCALE = 0.4;
/** About one sample point every this many pixels. */
const STEP_PX = 3;
/** Arrowhead stroke length (px, full size) and half the angle between its two strokes: an open V. */
const HEAD_LENGTH = 17;
const HEAD_HALF_ANGLE = (32 * Math.PI) / 180;

const rad = (deg: number) => (deg * Math.PI) / 180;
const round = (n: number) => Math.round(n * 10) / 10;
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const scaleBy = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
/** A screen direction `deg` degrees below the horizontal (negative: above). */
const dir = (deg: number): Point => ({ x: Math.cos(rad(deg)), y: Math.sin(rad(deg)) });

/**
 * The arrowhead's two strokes, drawn at the origin pointing right (+x): the caller puts them at
 * the tip and turns them by `angle`, so the tip can nudge along its own x axis.
 */
export const ARROW_HEAD: readonly [string, string] = [1, -1].map((side) => {
  const x = -HEAD_LENGTH * Math.cos(HEAD_HALF_ANGLE);
  const y = side * HEAD_LENGTH * Math.sin(HEAD_HALF_ANGLE);
  return `M0 0 L${round(x)} ${round(y)}`;
}) as [string, string];

type Cubic = [Point, Point, Point, Point];

function cubicAt([p0, p1, p2, p3]: Cubic, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** A circle arc as cubics (anticlockwise on screen from `fromDeg` to `toDeg`), at most 90° each. */
function arc(cx: number, cy: number, r: number, fromDeg: number, toDeg: number): Cubic[] {
  const at = (deg: number) => ({ x: cx + r * Math.cos(rad(deg)), y: cy - r * Math.sin(rad(deg)) });
  // Anticlockwise on screen: the heading at `deg` is (−sin, −cos).
  const heading = (deg: number) => ({ x: -Math.sin(rad(deg)), y: -Math.cos(rad(deg)) });
  const parts = Math.ceil((toDeg - fromDeg) / 90);
  const step = (toDeg - fromDeg) / parts;
  const handle = (4 / 3) * Math.tan(rad(step) / 4) * r;
  const out: Cubic[] = [];
  for (let i = 0; i < parts; i += 1) {
    const a = fromDeg + step * i;
    const b = a + step;
    out.push([
      at(a),
      add(at(a), scaleBy(heading(a), handle)),
      add(at(b), scaleBy(heading(b), -handle)),
      at(b),
    ]);
  }
  return out;
}

/**
 * The arrow's curves: the dip (start → lowest point, level there), the climb (→ into the loop from
 * below right, on its tangent), the loop (320° of a circle, ending at its bottom heading right), then
 * the S: right and up into the upright, then up and right to the tip.
 */
function curves({ start, dip, loop, riseX, tip }: ArrowPlan): Cubic[] {
  const { cx, cy, r } = loop;
  const ring = arc(cx, cy, r, JOIN_DEG, 270);
  const join = ring[0]![0];
  const joinHeading = { x: -Math.sin(rad(JOIN_DEG)), y: -Math.cos(rad(JOIN_DEG)) };
  const drop = distance(start, dip);
  const climb = distance(dip, join);
  const bottom = { x: cx, y: cy + r };
  const mid = { x: riseX, y: (bottom.y + tip.y) / 2 };
  const arrive = dir(ARRIVE_DEG);
  return [
    [
      start,
      add(start, scaleBy(dir(LEAVE_DEG), drop * 0.45)),
      add(dip, { x: -drop * 0.45, y: 0 }),
      dip,
    ],
    [dip, add(dip, { x: climb * 0.45, y: 0 }), add(join, scaleBy(joinHeading, -climb * 0.4)), join],
    ...ring,
    [
      bottom,
      add(bottom, { x: (riseX - bottom.x) * 0.62, y: 0 }),
      add(mid, { x: 0, y: (bottom.y - mid.y) * 0.62 }),
      mid,
    ],
    [
      mid,
      add(mid, { x: 0, y: -(mid.y - tip.y) * 0.62 }),
      add(tip, scaleBy(arrive, -(tip.x - riseX) * 0.62)),
      tip,
    ],
  ];
}

/** The arrow for a plan. */
export function curlyArrow(plan: ArrowPlan): CurlyArrow {
  const parts = curves(plan);
  const f = (p: Point) => `${round(p.x)} ${round(p.y)}`;
  const line = `M${f(parts[0]![0])} ${parts.map(([, a, b, c]) => `C${f(a)} ${f(b)} ${f(c)}`).join(' ')}`;
  const points: Point[] = [parts[0]![0]];
  for (const c of parts) {
    const n = Math.max(
      6,
      Math.ceil((distance(c[0], c[1]) + distance(c[1], c[2]) + distance(c[2], c[3])) / STEP_PX),
    );
    for (let i = 1; i <= n; i += 1) points.push(cubicAt(c, i / n));
  }
  // The tip points the way the last curve arrives.
  const [, , before, tip] = parts[parts.length - 1]!;
  const angle = (Math.atan2(tip.y - before.y, tip.x - before.x) * 180) / Math.PI;
  return {
    line,
    points,
    tip: { x: round(tip.x), y: round(tip.y) },
    angle: round(angle),
    headScale: round(Math.min(1, Math.max(0.75, plan.scale)) * 100) / 100,
  };
}

/** How close (px) the line may come to text, buttons and chips. */
export const CLEARANCE_PX = 10;

/** The points of the line that come closer than `CLEARANCE_PX` to any of the rects. */
export function hits(points: readonly Point[], obstacles: readonly Rect[]): Point[] {
  return points.filter((p) =>
    obstacles.some(
      (r) =>
        p.x > r.left - CLEARANCE_PX &&
        p.x < r.right + CLEARANCE_PX &&
        p.y > r.top - CLEARANCE_PX &&
        p.y < r.bottom + CLEARANCE_PX,
    ),
  );
}

export interface PlanInput {
  /** The "continue from this bouquet" button. */
  button: Rect;
  /** Where the tip goes: just left of the bouquet, at the flowers on top. */
  tip: Point;
  /** Text, buttons and chips the line must stay clear of (lines of text, not whole paragraphs). */
  obstacles: readonly Rect[];
}

/** The plan at one size, with any room left over shared between the climb and the S (`bias`). */
function layout(button: Rect, tip: Point, scale: number, bias: number): ArrowPlan {
  const height = button.bottom - button.top;
  const r = height * LOOP_R * scale;
  const start = { x: button.right + CLEARANCE_PX + 2, y: (button.top + button.bottom) / 2 };
  const spare = Math.max(0, tip.x - start.x - SPAN * r);
  const dip = { x: start.x + TO_DIP * r, y: button.bottom + Math.max(4, 0.15 * r) };
  const cx = dip.x + TO_LOOP * r + spare * bias;
  const riseX = cx + TO_RISE * r + spare * (1 - bias);
  // The loop at the lead's level; if that leaves the S taller than it should be, half of the extra
  // height goes to the climb instead (the loop moves up), so neither stretches much.
  const s = start.y - LOOP_UP * r + r - tip.y;
  const tall = Math.max(S_MIN * r, s > S_MAX * r ? S_MAX * r + (s - S_MAX * r) / 2 : s);
  return { start, dip, loop: { cx, cy: tip.y + tall - r, r }, riseX, tip, scale };
}

/**
 * Where the arrow goes: full size when there is room (a little bigger when there is plenty), the
 * whole drawing smaller when the button is close to the bouquet; if it would touch text, the loop
 * moves along first, then the drawing shrinks. Null when even the smallest has no room.
 */
export function planArrow({ button, tip, obstacles }: PlanInput): ArrowPlan | null {
  const height = button.bottom - button.top;
  const run = tip.x - (button.right + CLEARANCE_PX + 2);
  const fit = Math.min(MAX_SCALE, run / (SPAN * LOOP_R * height));
  if (fit < MIN_SCALE) return null;
  let best: { plan: ArrowPlan; count: number } | null = null;
  for (const shrink of [1, 0.9, 0.8, 0.7]) {
    const scale = fit * shrink;
    if (scale < MIN_SCALE) break;
    for (const bias of [0.5, 0.7, 0.3, 0.9, 0.1]) {
      const plan = layout(button, tip, scale, bias);
      const count = hits(curlyArrow(plan).points, obstacles).length;
      if (count === 0) return plan;
      if (!best || count < best.count) best = { plan, count };
      // No room left over: every bias is the same plan.
      if (tip.x - plan.start.x - SPAN * plan.loop.r < 1) break;
    }
  }
  return best?.plan ?? null;
}
