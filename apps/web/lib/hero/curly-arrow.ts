// The curly arrow of the desktop hero (#11, DESIGN.md §8–9, round 4: docs/design/refs/
// hero-arrow-th-3.png, hero-arrow-en-3.png). Two shapes, picked from the room between the
// "continue from this bouquet" button and the bouquet (never from the language):
//   - `dip` (room to the right of the button): from the button's right it sinks into a soft U just
//     below the button, rises into one round anticlockwise loop at the lead's level (the way out
//     crossing the way in under it), leaves at the bottom and sweeps up in a vertical S to the tip;
//   - `arc` (the button runs close to the bouquet): from the top of the button, right of its middle,
//     a wide arc up and to the right over the lead, one round clockwise loop, then a long sweep up
//     to the tip.
// Both end in an open V at the flowers on top of the bouquet. The line is one curvature-continuous
// cubic spline through a handful of points (a circle's worth of them for the loop), written as
// cubic Béziers: at every join the handles either side lie on one straight line (G1), and the bend
// itself changes smoothly from one segment to the next (G2), so there is no corner or kink anywhere.
// Pure geometry (no DOM), unit-tested; components/shop/home/HeroArrow.tsx measures, draws, animates.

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

export type ArrowShape = 'dip' | 'arc';

/**
 * Where the arrow goes: the points the line passes through (`through`, start first, tip last) with
 * its heading as it leaves and as it arrives (degrees, 0 = right, 90 = down), and the loop it makes
 * (a circle). `scale` is the size of the drawing against its full size.
 */
export interface ArrowPlan {
  shape: ArrowShape;
  through: Point[];
  leave: number;
  arrive: number;
  loop: { cx: number; cy: number; r: number };
  scale: number;
}

export interface CurlyArrow {
  /** The line, as an SVG path of cubic Béziers (`M … C …`), in the same pixels as the plan. */
  line: string;
  /** The Béziers themselves (start, handle, handle, end), for checks. */
  segments: Cubic[];
  /** Points along the line about every 3px, for hit checks. */
  points: Point[];
  /** Where it ends. */
  tip: Point;
  /** The way the tip points, in degrees (0 = right, 90 = down, as SVG `rotate`). */
  angle: number;
  /** How big the arrowhead is drawn (1 = `ARROW_HEAD` as is). */
  headScale: number;
}

export type Cubic = [Point, Point, Point, Point];

/** About one sample point every this many pixels. */
const STEP_PX = 3;
/** One point of the loop every this many degrees at most. */
const RING_STEP_DEG = 30;
/** Arrowhead stroke length (px, full size) and half the angle between its two strokes: an open V. */
const HEAD_LENGTH = 17;
const HEAD_HALF_ANGLE = (32 * Math.PI) / 180;

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;
const round = (n: number) => Math.round(n * 10) / 10;
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const scaleBy = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
/** A screen direction `d` degrees below the horizontal (negative: above). */
const dir = (d: number): Point => ({ x: Math.cos(rad(d)), y: Math.sin(rad(d)) });

/**
 * The arrowhead's two strokes, drawn at the origin pointing right (+x): the caller puts them at
 * the tip and turns them by `angle`, so the tip can nudge along its own x axis.
 */
export const ARROW_HEAD: readonly [string, string] = [1, -1].map((side) => {
  const x = -HEAD_LENGTH * Math.cos(HEAD_HALF_ANGLE);
  const y = side * HEAD_LENGTH * Math.sin(HEAD_HALF_ANGLE);
  return `M0 0 L${round(x)} ${round(y)}`;
}) as [string, string];

export function cubicAt([p0, p1, p2, p3]: Cubic, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** Solves a tridiagonal system (Thomas): a = below, b = diagonal, c = above, d = right side. */
function tridiagonal(a: number[], b: number[], c: number[], d: number[]): number[] {
  const n = d.length;
  const cp = new Array<number>(n).fill(0);
  const dp = new Array<number>(n).fill(0);
  cp[0] = c[0]! / b[0]!;
  dp[0] = d[0]! / b[0]!;
  for (let i = 1; i < n; i += 1) {
    const m = b[i]! - a[i]! * cp[i - 1]!;
    cp[i] = c[i]! / m;
    dp[i] = (d[i]! - a[i]! * dp[i - 1]!) / m;
  }
  const x = new Array<number>(n).fill(0);
  x[n - 1] = dp[n - 1]!;
  for (let i = n - 2; i >= 0; i -= 1) x[i] = dp[i]! - cp[i]! * x[i + 1]!;
  return x;
}

/**
 * The cubic spline through `knots`, parametrised by the distance between them, with the given
 * headings at its two ends (clamped): continuous in position, heading and bend everywhere. Each
 * piece becomes one Bézier whose handles are the spline's derivative at its ends, so the handles
 * either side of every join lie on one line through it.
 */
function spline(knots: readonly Point[], leave: number, arrive: number): Cubic[] {
  const n = knots.length - 1;
  const h = knots.slice(1).map((p, i) => distance(knots[i]!, p));
  const a = new Array<number>(n + 1).fill(0);
  const b = new Array<number>(n + 1).fill(0);
  const c = new Array<number>(n + 1).fill(0);
  const dx = new Array<number>(n + 1).fill(0);
  const dy = new Array<number>(n + 1).fill(0);
  const [start, end] = [dir(leave), dir(arrive)];
  b[0] = 1;
  dx[0] = start.x;
  dy[0] = start.y;
  b[n] = 1;
  dx[n] = end.x;
  dy[n] = end.y;
  for (let i = 1; i < n; i += 1) {
    const [h0, h1] = [h[i - 1]!, h[i]!];
    const [p0, p1, p2] = [knots[i - 1]!, knots[i]!, knots[i + 1]!];
    a[i] = h1;
    b[i] = 2 * (h0 + h1);
    c[i] = h0;
    dx[i] = 3 * ((h1 * (p1.x - p0.x)) / h0 + (h0 * (p2.x - p1.x)) / h1);
    dy[i] = 3 * ((h1 * (p1.y - p0.y)) / h0 + (h0 * (p2.y - p1.y)) / h1);
  }
  const vx = tridiagonal(a, b, c, dx);
  const vy = tridiagonal(a, b, c, dy);
  return h.map((len, i) => {
    const p0 = knots[i]!;
    const p3 = knots[i + 1]!;
    return [
      p0,
      { x: p0.x + (vx[i]! * len) / 3, y: p0.y + (vy[i]! * len) / 3 },
      { x: p3.x - (vx[i + 1]! * len) / 3, y: p3.y - (vy[i + 1]! * len) / 3 },
      p3,
    ];
  });
}

/**
 * Points on a circle, from screen angle `from` (degrees, 0 = right, 90 = down) turning `sweep`
 * degrees (positive: clockwise on screen), at most `RING_STEP_DEG` apart, both ends included.
 */
function ring(cx: number, cy: number, r: number, from: number, sweep: number): Point[] {
  const parts = Math.ceil(Math.abs(sweep) / RING_STEP_DEG);
  return Array.from({ length: parts + 1 }, (_, i) => {
    const a = rad(from + (sweep * i) / parts);
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
}

/** The heading (degrees) of a circle at screen angle `at`, turning clockwise (1) or not (-1). */
const ringHeading = (at: number, turn: 1 | -1) => (turn === 1 ? at + 90 : at - 90);

/** Points along a cubic, about `gap` apart, without its first point. */
function along(curve: Cubic, gap: number): Point[] {
  const length =
    distance(curve[0], curve[1]) + distance(curve[1], curve[2]) + distance(curve[2], curve[3]);
  const parts = Math.max(1, Math.round(length / gap));
  return Array.from({ length: parts }, (_, i) => cubicAt(curve, (i + 1) / parts));
}

/**
 * A guide curve from `p` heading `from` to `q` heading `to`, with the handles of a circular arc
 * turning that much (the bend spread evenly, not bunched at its ends), times `k`.
 */
function guide(p: Point, from: number, q: Point, to: number, k = 1): Cubic {
  const turn = Math.abs(Math.atan2(Math.sin(rad(to - from)), Math.cos(rad(to - from))));
  const arc = turn < 1e-3 ? 1 / 3 : ((4 / 3) * Math.tan(turn / 4)) / (2 * Math.sin(turn / 2));
  const len = distance(p, q) * arc * k;
  return [p, add(p, scaleBy(dir(from), len)), sub(q, scaleBy(dir(to), len)), q];
}

/** The arrow for a plan. */
export function curlyArrow(plan: ArrowPlan): CurlyArrow {
  const segments = spline(plan.through, plan.leave, plan.arrive);
  const f = (p: Point) => `${round(p.x)} ${round(p.y)}`;
  const line = `M${f(segments[0]![0])} ${segments.map(([, a, b, c]) => `C${f(a)} ${f(b)} ${f(c)}`).join(' ')}`;
  const points: Point[] = [segments[0]![0]];
  for (const c of segments) {
    const n = Math.max(
      4,
      Math.ceil((distance(c[0], c[1]) + distance(c[1], c[2]) + distance(c[2], c[3])) / STEP_PX),
    );
    for (let i = 1; i <= n; i += 1) points.push(cubicAt(c, i / n));
  }
  const tip = plan.through[plan.through.length - 1]!;
  return {
    line,
    segments,
    points,
    tip: { x: round(tip.x), y: round(tip.y) },
    angle: round(plan.arrive),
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

// ── dip: room to the right of the button ─────────────────────────────────────────────────────────

/** The loop's radius at full size, against the button's height. */
const DIP_R = 0.8;
/**
 * Across, in loop radii at full size: start → the bottom of the U, → loop centre, → the S's upright,
 * → tip. They add up to `DIP_SPAN`.
 */
const TO_DIP = 1.7;
const TO_LOOP = 2.3;
const TO_RISE = 2.4;
const TO_TIP = 1.6;
const DIP_SPAN = TO_DIP + TO_LOOP + TO_RISE + TO_TIP;
/** The loop centre sits this many radii above the start (about the lead's level). */
const LOOP_UP = 1.75;
/** How tall the S is (loop bottom → tip), in radii: stretched no further than `S_MAX`. */
const S_MIN = 2.6;
const S_MAX = 4;
/** The bottom of the U, below the button (radii). */
const DIP_DOWN = 0.25;
/** It arrives at the tip heading this far up (degrees). */
const DIP_ARRIVE = -6;
/** The S's two bends: handle length against the distance they span (smaller: rounder bends). */
const S_HANDLE = 1;
/** `dip` is used from this size of its full drawing up; below it, `arc`. */
const DIP_MIN_SCALE = 0.72;
const MAX_SCALE = 1.1;

/** The `dip` drawing at one size, any room left over shared between the climb and the S (`bias`). */
export function dipPlan(button: Rect, tip: Point, scale: number, bias: number): ArrowPlan {
  const height = button.bottom - button.top;
  const r = height * DIP_R * scale;
  const start = { x: button.right + CLEARANCE_PX + 2, y: (button.top + button.bottom) / 2 };
  const spare = Math.max(0, tip.x - start.x - DIP_SPAN * r);
  const low = { x: start.x + TO_DIP * r, y: button.bottom + DIP_DOWN * r };
  const cx = low.x + TO_LOOP * r + spare * bias;
  const riseX = cx + TO_RISE * r + spare * (1 - bias);
  // The loop at the lead's level; if that leaves the S taller than it should be, half of the extra
  // height goes to the climb instead (the loop moves up), so neither stretches much.
  const s = start.y - LOOP_UP * r + r - tip.y;
  const tall = Math.max(S_MIN * r, s > S_MAX * r ? S_MAX * r + (s - S_MAX * r) / 2 : s);
  const cy = tip.y + tall - r;

  // The U: level at its bottom, rising into the loop on a near-circular arc, so the bend grows
  // steadily from the bottom into the loop. Where it meets the loop (below right of it), the heading
  // up out of the U is twice the angle of the straight line from the bottom (a circle's chord), so
  // both arcs agree there.
  let join = 30;
  for (let a = 75; a >= 5; a -= 1) {
    const p = { x: cx + r * Math.cos(rad(a)), y: cy + r * Math.sin(rad(a)) };
    const chord = deg(Math.atan2(low.y - p.y, p.x - low.x));
    join = a;
    // Anticlockwise at screen angle a, the line heads (a − 90)°: up and to the right.
    if (90 - a >= 2 * chord) break;
  }
  const entry = { x: cx + r * Math.cos(rad(join)), y: cy + r * Math.sin(rad(join)) };
  const gap = 0.8 * r;
  // Start → bottom of the U: one arc, leaving downwards at twice its chord's angle, level at the
  // bottom (so it bends the same way all along, no wobble as it leaves the button).
  const leave = Math.min(50, 2 * deg(Math.atan2(low.y - start.y, low.x - start.x)));
  const sink = guide(start, leave, low, 0);
  const climb = guide(low, 0, entry, join - 90);
  // Anticlockwise from below right, round to the bottom (heading right).
  const loop = ring(cx, cy, r, join, -(join + 270));
  const bottom = loop[loop.length - 1]!;
  const mid = { x: riseX, y: (bottom.y + tip.y) / 2 };
  const up = guide(bottom, 0, mid, -90, S_HANDLE);
  const over = guide(mid, -90, tip, DIP_ARRIVE, S_HANDLE);
  return {
    shape: 'dip',
    through: [
      start,
      ...along(sink, gap),
      ...along(climb, gap).slice(0, -1),
      // The loop's own first and last points are left to the spline: the bend grows into the
      // circle and eases out of it instead of jumping (and overshooting) at one point.
      ...loop.slice(1, -1),
      ...along(up, gap),
      ...along(over, gap),
    ],
    leave,
    arrive: DIP_ARRIVE,
    loop: { cx, cy, r },
    scale,
  };
}

// ── arc: the button runs close to the bouquet ────────────────────────────────────────────────────

/** The loop's radius at full size, against the button's height. */
const ARC_R = 0.6;
/** The loop centre, from the tip (radii): left of it and below it. */
const LOOP_LEFT = 3.7;
const LOOP_DOWN = 3.05;
/** The start, from the loop centre (radii): this far left of it. */
const START_LEFT = 5.6;
/** Where the start may sit along the top of the button (fractions of its width). */
const START_MIN = 0.45;
const START_MAX = 0.86;
/** It leaves the button heading this far up (degrees), and arrives at the tip this far up. */
const ARC_LEAVE = -58;
const ARC_ARRIVE = -4;
/**
 * The loop, clockwise: in near its top (where the arc from the start arrives without changing the
 * way it bends), round and out at its upper left (screen angle `ARC_OUT`), heading up and right.
 */
const ARC_OUT = 230;
/** Smallest the `arc` drawing gets against its full size. */
const ARC_MIN_SCALE = 0.55;
/** No arrow when the bouquet is closer than this to the button (button heights). */
const MIN_RUN = 2.2;

/** The `arc` drawing at one size, the loop moved `shift` radii along and the start `slide` along. */
export function arcPlan(button: Rect, tip: Point, scale: number, shift = 0, slide = 0): ArrowPlan {
  const height = button.bottom - button.top;
  const width = button.right - button.left;
  const r = height * ARC_R * scale;
  const startY = button.top - CLEARANCE_PX - 2;
  // The loop sits about two thirds of the way down from the tip to the start, beside the lead.
  const cy = Math.min(tip.y + LOOP_DOWN * r, startY - 1.2 * r);
  const cx = tip.x - (LOOP_LEFT - shift) * r;
  const startX = Math.min(
    button.left + START_MAX * width,
    Math.max(button.left + START_MIN * width, cx - START_LEFT * r + slide * width),
  );
  const start = { x: startX, y: startY };
  // The arc from the start bends clockwise all the way into the loop, which goes on clockwise: it
  // comes in where the loop's heading is what a circular arc from the start would arrive with
  // (twice its chord's angle, less the leaving angle).
  let into = -90;
  for (let a = -150; a <= -30; a += 1) {
    const p = { x: cx + r * Math.cos(rad(a)), y: cy + r * Math.sin(rad(a)) };
    const chord = deg(Math.atan2(p.y - start.y, p.x - start.x));
    into = a;
    if (ringHeading(a, 1) >= 2 * chord - ARC_LEAVE) break;
  }
  const loop = ring(cx, cy, r, into, ARC_OUT - into);
  const entry = loop[0]!;
  const exit = loop[loop.length - 1]!;
  const gap = 0.85 * r;
  const rise = guide(start, ARC_LEAVE, entry, ringHeading(into, 1));
  const sweep = guide(exit, ringHeading(ARC_OUT, 1), tip, ARC_ARRIVE);
  return {
    shape: 'arc',
    through: [start, ...along(rise, gap).slice(0, -1), ...loop.slice(1, -1), ...along(sweep, gap)],
    leave: ARC_LEAVE,
    arrive: ARC_ARRIVE,
    loop: { cx, cy, r },
    scale,
  };
}

// ── choosing ─────────────────────────────────────────────────────────────────────────────────────

/** How big the `dip` drawing can be between the button and the tip (1 = full size). */
export function dipFit(button: Rect, tip: Point): number {
  const height = button.bottom - button.top;
  const run = tip.x - (button.right + CLEARANCE_PX + 2);
  return Math.min(MAX_SCALE, run / (DIP_SPAN * DIP_R * height));
}

/**
 * Where the arrow goes. With room right of the button (the `dip` fits at `DIP_MIN_SCALE` or more)
 * the `dip` shape, its loop moved along, then shrunk a little, to stay clear of text; otherwise, or
 * when it cannot get clear, the `arc` shape over the lead, its loop moved and shrunk the same way.
 * The plan touching the fewest points of text when nothing is clear; null without room at all.
 */
export function planArrow({ button, tip, obstacles }: PlanInput): ArrowPlan | null {
  if (tip.x - button.right < MIN_RUN * (button.bottom - button.top)) return null;
  let best: { plan: ArrowPlan; count: number } | null = null;
  const consider = (plan: ArrowPlan) => {
    const count = hits(curlyArrow(plan).points, obstacles).length;
    if (!best || count < best.count) best = { plan, count };
    return count === 0;
  };
  const fit = dipFit(button, tip);
  if (fit >= DIP_MIN_SCALE) {
    for (const shrink of [1, 0.92, 0.84]) {
      const scale = fit * shrink;
      if (scale < DIP_MIN_SCALE) break;
      for (const bias of [0.5, 0.7, 0.3, 0.9, 0.1]) {
        if (consider(dipPlan(button, tip, scale, bias))) return best!.plan;
      }
    }
  }
  const dip = best as { plan: ArrowPlan; count: number } | null;
  best = null;
  for (const scale of [1, 0.9, 0.8, 0.7, 0.62, ARC_MIN_SCALE]) {
    for (const shift of [0, 0.5, -0.5, 1]) {
      for (const slide of [0, 0.1, -0.1]) {
        if (consider(arcPlan(button, tip, scale, shift, slide))) return best!.plan;
      }
    }
  }
  const arc = best as { plan: ArrowPlan; count: number } | null;
  if (dip && (!arc || dip.count <= arc.count)) return dip.plan;
  return arc?.plan ?? null;
}
