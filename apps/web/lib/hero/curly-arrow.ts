// The hand-drawn curly arrow of the desktop hero (#11, DESIGN.md §8–9): from the "continue from
// this bouquet" button to the bouquet, bowing up, with one loop half way. Pure geometry (no DOM),
// unit-tested; components/shop/home/HeroArrow.tsx draws and animates it. Drawn from scratch: a
// bow, a prolate trochoid for the loop and a slight wobble — no traced picture.

export interface Point {
  x: number;
  y: number;
}

export interface CurlyArrow {
  /** The line, as an SVG path (`M … L …`), in the same pixels as the two ends. */
  line: string;
  /** Where it ends. */
  tip: Point;
  /** The way the tip points, in degrees (0 = right, 90 = down, as SVG `rotate`). */
  angle: number;
}

/** How far the line bows up, as a fraction of its length. */
const BOW = 0.16;
/** Radius of the loop, as a fraction of the length (a loop needs more than window / 2π). */
const LOOP_RADIUS = 0.07;
/** Where the loop starts and ends along the line (fractions of the length). */
const LOOP_FROM = 0.34;
const LOOP_TO = 0.62;
/** Points along the line: enough for a smooth curve with round joins. */
const STEPS = 160;
/** Arrowhead stroke length (px) and half the angle between its two strokes. */
const HEAD_LENGTH = 16;
const HEAD_HALF_ANGLE = (32 * Math.PI) / 180;

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * The arrowhead's two strokes, drawn at the origin pointing right (+x): the caller puts them at
 * the tip and turns them by `angle`, so the tip can nudge along its own x axis.
 */
export const ARROW_HEAD: readonly [string, string] = [1, -1].map((side) => {
  const x = -HEAD_LENGTH * Math.cos(HEAD_HALF_ANGLE);
  const y = side * HEAD_LENGTH * Math.sin(HEAD_HALF_ANGLE);
  return `M0 0 L${round(x)} ${round(y)}`;
}) as [string, string];

function smoothstep(from: number, to: number, t: number): number {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

/**
 * The point at `t` (0 at the start, 1 at the tip) in the line's own frame: x along the line, y up
 * from it, both in fractions of its length. The loop's angle eases in and out, so it joins the bow
 * without a kink; over its top the line runs backwards, which is what makes it cross itself.
 */
export function curlyPoint(t: number): Point {
  const angle = 2 * Math.PI * smoothstep(LOOP_FROM, LOOP_TO, t);
  const wobble = 0.0035 * Math.sin(t * 9) + 0.0015 * Math.sin(t * 17 + 1.3);
  const bow = Math.sin(Math.PI * t);
  return {
    x: t + LOOP_RADIUS * Math.sin(angle),
    y: (BOW + wobble) * bow + LOOP_RADIUS * (1 - Math.cos(angle)),
  };
}

/** The arrow from `start` to `end` (screen pixels, y down). */
export function curlyArrow(start: Point, end: Point): CurlyArrow {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  // "Up" from the line = its direction turned a quarter to the left on screen.
  const toScreen = ({ x, y }: Point): Point => ({
    x: start.x + x * dx + y * dy,
    y: start.y + x * dy - y * dx,
  });
  const points: Point[] = [];
  for (let i = 0; i <= STEPS; i += 1) points.push(toScreen(curlyPoint(i / STEPS)));
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${round(p.x)} ${round(p.y)}`).join(' ');
  // The tip points the way the line arrives (from a point a little before the end).
  const tip = points[STEPS]!;
  const before = points[STEPS - 6]!;
  const angle = (Math.atan2(tip.y - before.y, tip.x - before.x) * 180) / Math.PI;
  return { line, tip: { x: round(tip.x), y: round(tip.y) }, angle: round(angle) };
}
