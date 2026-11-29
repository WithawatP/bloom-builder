// The hand-drawn curly arrow of the desktop hero (#11, DESIGN.md §8–9): from the right of the
// "continue from this bouquet" button, up and to the right into one tall loop that crosses itself
// on the way out, then down and on almost level to the bouquet, ending in an open V. Pure geometry
// (no DOM), unit-tested; components/shop/home/HeroArrow.tsx measures the page, draws and animates.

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

/** The loop: an ellipse, leaning a little like handwriting. */
export interface Loop {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface ArrowPlan {
  start: Point;
  loop: Loop;
  tip: Point;
}

export interface CurlyArrow {
  /** The line, as an SVG path (`M … L …`), in the same pixels as the plan. */
  line: string;
  /** The points of the line, for hit checks. */
  points: Point[];
  /** Where it ends. */
  tip: Point;
  /** The way the tip points, in degrees (0 = right, 90 = down, as SVG `rotate`). */
  angle: number;
}

/** The loop leans this far to the right (radians), as a hand drawing it quickly would. */
const LEAN = (10 * Math.PI) / 180;
/** The line leaves the button rising this steeply (radians above the horizontal). */
const RISE_ANGLE = (26 * Math.PI) / 180;
/** About one point every this many pixels: smooth curves with round joins. */
const STEP_PX = 3;
/** Arrowhead stroke length (px) and half the angle between its two strokes: an open V. */
const HEAD_LENGTH = 24;
const HEAD_HALF_ANGLE = (34 * Math.PI) / 180;

const round = (n: number) => Math.round(n * 10) / 10;
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const unit = (a: Point): Point => scale(a, 1 / (Math.hypot(a.x, a.y) || 1));

/**
 * The arrowhead's two strokes, drawn at the origin pointing right (+x): the caller puts them at
 * the tip and turns them by `angle`, so the tip can nudge along its own x axis.
 */
export const ARROW_HEAD: readonly [string, string] = [1, -1].map((side) => {
  const x = -HEAD_LENGTH * Math.cos(HEAD_HALF_ANGLE);
  const y = side * HEAD_LENGTH * Math.sin(HEAD_HALF_ANGLE);
  return `M0 0 L${round(x)} ${round(y)}`;
}) as [string, string];

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/**
 * A point of the loop and the way the line runs there. `phi` 0 is its right side, going up first
 * (anticlockwise on screen): over the top, down the left, and out of the bottom heading right.
 */
function loopAt({ cx, cy, rx, ry }: Loop, phi: number): { at: Point; heading: Point } {
  const x = rx * Math.cos(phi);
  const y = -ry * Math.sin(phi);
  const dx = -rx * Math.sin(phi);
  const dy = -ry * Math.cos(phi);
  const cos = Math.cos(LEAN);
  const sin = Math.sin(LEAN);
  // Leaning right = the top moves right: a shear-free turn by -LEAN on screen.
  return {
    at: { x: cx + x * cos - y * sin, y: cy + x * sin + y * cos },
    heading: unit({ x: dx * cos - dy * sin, y: dx * sin + dy * cos }),
  };
}

function sampleCubic(p0: Point, p1: Point, p2: Point, p3: Point, out: Point[]) {
  const n = Math.max(
    8,
    Math.ceil((distance(p0, p1) + distance(p1, p2) + distance(p2, p3)) / STEP_PX),
  );
  for (let i = 1; i <= n; i += 1) out.push(cubic(p0, p1, p2, p3, i / n));
}

/**
 * The arrow for a plan: a cubic from the start up into the loop's right side (arriving straight up
 * the loop's lean), the loop (three quarters of an ellipse and a little more, so the way out
 * crosses the way in), then a cubic from the loop's bottom to the tip, level at both ends with a
 * slight sag between, as a hand drawing a long straight line does.
 */
export function curlyArrow({ start, loop, tip }: ArrowPlan): CurlyArrow {
  const points: Point[] = [start];
  const enter = loopAt(loop, 0);
  const leave = loopAt(loop, 1.5 * Math.PI);
  const rise = distance(start, enter.at);
  sampleCubic(
    start,
    add(start, scale({ x: Math.cos(RISE_ANGLE), y: -Math.sin(RISE_ANGLE) }, rise * 0.42)),
    add(enter.at, scale(enter.heading, -Math.max(loop.ry * 1.1, rise * 0.32))),
    enter.at,
    points,
  );
  const loopSteps = Math.ceil((1.5 * Math.PI * (loop.rx + loop.ry)) / 2 / STEP_PX);
  for (let i = 1; i <= loopSteps; i += 1)
    points.push(loopAt(loop, (1.5 * Math.PI * i) / loopSteps).at);
  const run = Math.max(1, tip.x - leave.at.x);
  sampleCubic(
    leave.at,
    add(leave.at, scale(leave.heading, run * 0.32)),
    { x: tip.x - run * 0.42, y: tip.y + Math.min(4, run * 0.02) },
    tip,
    points,
  );
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${round(p.x)} ${round(p.y)}`).join(' ');
  // The tip points the way the line arrives (from a point a little before the end).
  const before = points[points.length - 5]!;
  const angle = (Math.atan2(tip.y - before.y, tip.x - before.x) * 180) / Math.PI;
  return { line, points, tip: { x: round(tip.x), y: round(tip.y) }, angle: round(angle) };
}

/** How close (px) the line may come to text and buttons. */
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
  /** Where the tip goes: just left of the bouquet, at the flowers and the mouth of the paper. */
  tip: Point;
  /** Text and buttons the line must stay clear of (lines of text, not whole paragraphs). */
  obstacles: readonly Rect[];
}

/**
 * Where the loop goes. It is 1.7 times as tall as the button and its bottom is level with the
 * tip, so after it the line runs on almost level; it sits half way along, or as near to that as
 * it can be without touching the text (further right first, then a smaller loop). Null when there
 * is no room for it.
 */
export function planArrow({ button, tip, obstacles }: PlanInput): ArrowPlan | null {
  const height = button.bottom - button.top;
  const start = { x: button.right + CLEARANCE_PX + 2, y: button.top + height * 0.6 };
  const run = tip.x - start.x;
  let best: { plan: ArrowPlan; count: number } | null = null;
  for (const size of [0.85, 0.78, 0.72]) {
    const ry = height * size;
    const rx = ry * 0.6;
    if (run < rx * 6) continue;
    const cy = tip.y + 4 - ry;
    for (const along of [0.5, 0.54, 0.46, 0.58, 0.62, 0.66, 0.42]) {
      const plan: ArrowPlan = { start, loop: { cx: start.x + run * along, cy, rx, ry }, tip };
      const count = hits(curlyArrow(plan).points, obstacles).length;
      if (count === 0) return plan;
      if (!best || count < best.count) best = { plan, count };
    }
  }
  return best?.plan ?? null;
}
