import { describe, expect, it } from 'vitest';
import {
  ARROW_HEAD,
  type ArrowPlan,
  arcPlan,
  CLEARANCE_PX,
  type Cubic,
  curlyArrow,
  dipPlan,
  hits,
  planArrow,
  type Point,
  type Rect,
} from './curly-arrow';
import { HERO_CLOUD_RIGHT, heroArrowTip, stillToStage } from './silhouette';

function pointsOf(line: string) {
  return [...line.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
  }));
}

/** Where two segments of the line cross (segments next to each other never count). */
function crossings(points: readonly Point[]): Point[] {
  const found: Point[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    for (let j = i + 2; j < points.length - 1; j += 1) {
      const [a, b, c, d] = [points[i]!, points[i + 1]!, points[j]!, points[j + 1]!];
      const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      if (den === 0) continue;
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
      const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
      if (t > 0 && t < 1 && u > 0 && u < 1)
        found.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
  }
  return found;
}

/** The biggest change of heading (degrees) from one short step of the line to the next. */
function sharpestTurn(points: readonly Point[]): number {
  let worst = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const turn = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    const wrapped = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    worst = Math.max(worst, (wrapped * 180) / Math.PI);
  }
  return worst;
}

/** The points within half a pixel of the circle. */
function onCircle(points: readonly Point[], { cx, cy, r }: { cx: number; cy: number; r: number }) {
  return points.filter((p) => Math.abs(Math.hypot(p.x - cx, p.y - cy) - r) < 0.5);
}

const R = (left: number, top: number, right: number, bottom: number): Rect => ({
  left,
  top,
  right,
  bottom,
});

// The hero at 1920x960 as in docs/design/refs/hero-arrow-th-3.png and hero-arrow-en-3.png: the
// "continue" button, every line of text, button and chip, and the tip at the flowers on top.
const layouts = {
  th: {
    button: R(590, 516, 777, 572),
    tip: { x: 1165, y: 345 },
    obstacles: [
      R(428, 295, 978, 345),
      R(428, 360, 593, 405),
      R(428, 430, 857, 452),
      R(428, 458, 620, 480),
      R(428, 516, 578, 572),
      R(590, 516, 777, 572),
      R(428, 605, 802, 637),
    ],
  },
  en: {
    button: R(660, 514, 982, 570),
    tip: { x: 1165, y: 342 },
    obstacles: [
      R(428, 293, 818, 343),
      R(428, 355, 743, 403),
      R(428, 428, 861, 450),
      R(428, 456, 668, 478),
      R(428, 514, 647, 570),
      R(660, 514, 982, 570),
      R(428, 603, 950, 635),
    ],
  },
};

const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });

/** Curvature (1/px, positive = clockwise on screen) of a cubic at its start (0) or end (1). */
function endCurvature([p0, p1, p2, p3]: Cubic, end: 0 | 1): number {
  // At either end: (2/3)·(handle × next leg)/|handle|³, with the legs taken in the line's direction.
  const [a, b, c] = end === 0 ? [p0, p1, p2] : [p1, p2, p3];
  const [first, second] = [sub(b, a), sub(c, b)];
  const handle = end === 0 ? first : second;
  return ((2 / 3) * cross(first, second)) / Math.hypot(handle.x, handle.y) ** 3;
}

/** Curvature along the whole line, sampled finely (1/px). */
function curvatures(segments: readonly Cubic[]): number[] {
  const out: number[] = [];
  for (const [p0, p1, p2, p3] of segments) {
    for (let i = 0; i <= 30; i += 1) {
      const t = i / 30;
      const u = 1 - t;
      const d1 = {
        x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
        y: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
      };
      const d2 = {
        x: 6 * u * (p2.x - 2 * p1.x + p0.x) + 6 * t * (p3.x - 2 * p2.x + p1.x),
        y: 6 * u * (p2.y - 2 * p1.y + p0.y) + 6 * t * (p3.y - 2 * p2.y + p1.y),
      };
      out.push(cross(d1, d2) / Math.hypot(d1.x, d1.y) ** 3);
    }
  }
  return out;
}

/** Every way a line can fail to be smooth, checked on every plan below. */
function expectSmooth(plan: ArrowPlan) {
  const arrow = curlyArrow(plan);
  const { segments } = arrow;
  const r = plan.loop.r;
  expect(arrow.line).toMatch(/^M[\d. -]+( C[\d. -]+)+$/);
  for (let i = 1; i < segments.length; i += 1) {
    const [, , before, join] = segments[i - 1]!;
    const [, after] = segments[i]!;
    const back = sub(join, before);
    const ahead = sub(after, join);
    // G1: the handles either side of the join on one straight line through it, the same way.
    const sin = cross(back, ahead) / (Math.hypot(back.x, back.y) * Math.hypot(ahead.x, ahead.y));
    expect(Math.abs(sin), `join ${i}`).toBeLessThan(1e-6);
    expect(back.x * ahead.x + back.y * ahead.y).toBeGreaterThan(0);
    // G2: the same bend either side of the join.
    const jump = Math.abs(endCurvature(segments[i - 1]!, 1) - endCurvature(segments[i]!, 0)) * r;
    expect(jump, `join ${i}`).toBeLessThan(1e-6);
  }
  // The bend changes gradually: never more than a few hundredths of the loop's from one sample to
  // the next, and never much tighter than the loop itself.
  const k = curvatures(segments);
  for (let i = 1; i < k.length; i += 1) expect(Math.abs(k[i]! - k[i - 1]!) * r).toBeLessThan(0.06);
  expect(Math.max(...k.map(Math.abs)) * r).toBeLessThan(1.15);
  expect(sharpestTurn(arrow.points)).toBeLessThan(10);
  // The loop is a circle, not an oval: most of a turn lies within half a pixel of it.
  expect(onCircle(arrow.points, plan.loop).length * 3).toBeGreaterThan(2 * Math.PI * r * 0.7);
}

/** The index of the first point from `from` on that comes closest to the loop at screen angle `deg`. */
function nearest(points: readonly Point[], loop: ArrowPlan['loop'], deg: number, from = 0) {
  const target = {
    x: loop.cx + loop.r * Math.cos((deg * Math.PI) / 180),
    y: loop.cy + loop.r * Math.sin((deg * Math.PI) / 180),
  };
  const away = (i: number) => Math.hypot(points[i]!.x - target.x, points[i]!.y - target.y);
  let best = from;
  for (let i = from; i < points.length; i += 1) if (away(i) < away(best)) best = i;
  return best;
}

/** The curvature samples that belong to points[from..to) (both sampled along the same line). */
function curvatureShare(arrow: ReturnType<typeof curlyArrow>, from: number, to: number) {
  const k = curvatures(arrow.segments);
  const at = (i: number) => Math.round((i / arrow.points.length) * k.length);
  return k.slice(at(from), at(to));
}

describe('curly arrow (#11, round 4): the shape is picked from the room right of the button', () => {
  it('Thai at 1920: room to the right, the dip; English at 1920: little room, the arc', () => {
    expect(planArrow(layouts.th)!.shape).toBe('dip');
    expect(planArrow(layouts.en)!.shape).toBe('arc');
  });

  it('only the room decides, not the words', () => {
    const near = { x: layouts.th.button.right + 190, y: layouts.th.tip.y };
    expect(planArrow({ ...layouts.th, tip: near })!.shape).toBe('arc');
    const far = { x: layouts.en.button.right + 390, y: layouts.en.tip.y };
    expect(planArrow({ button: layouts.en.button, tip: far, obstacles: [] })!.shape).toBe('dip');
  });

  it('clear of every line of text, button and chip in both reference layouts', () => {
    for (const layout of Object.values(layouts)) {
      expect(hits(curlyArrow(planArrow(layout)!).points, layout.obstacles)).toEqual([]);
    }
  });

  it('no arrow without room for it', () => {
    const { button } = layouts.th;
    expect(planArrow({ button, tip: { x: button.right + 40, y: 345 }, obstacles: [] })).toBeNull();
  });

  it('the head is an open V of two strokes, swept back either side, sized to the line', () => {
    const [a, b] = ARROW_HEAD.map(pointsOf);
    for (const stroke of [a!, b!]) {
      expect(stroke[0]).toEqual({ x: 0, y: 0 });
      const length = Math.hypot(stroke[1]!.x, stroke[1]!.y);
      expect(length).toBeGreaterThanOrEqual(14);
      expect(length).toBeLessThanOrEqual(20);
      expect(stroke[1]!.x).toBeLessThan(-10);
    }
    expect(a![1]!.y).toBeCloseTo(-b![1]!.y, 5);
  });
});

describe('the dip (room right of the button)', () => {
  const { button, tip } = layouts.th;
  const height = button.bottom - button.top;
  const plan = planArrow(layouts.th)!;
  const arrow = curlyArrow(plan);
  const { points } = arrow;
  const { cx, cy, r } = plan.loop;

  it('smooth all the way: G1 and G2 at every join, a round loop', () => {
    expectSmooth(plan);
    for (const scale of [0.75, 0.9, 1.1]) {
      for (const bias of [0.1, 0.5, 0.9]) expectSmooth(dipPlan(button, tip, scale, bias));
    }
  });

  it('leaves the button at its middle into a soft U just below it, then up into the loop', () => {
    expect(points[0]!.x).toBeGreaterThan(button.right + CLEARANCE_PX);
    expect(points[0]!.y).toBeCloseTo((button.top + button.bottom) / 2, 5);
    const lowest = Math.max(...points.map((p) => p.y));
    expect(lowest).toBeGreaterThan(button.bottom);
    expect(lowest).toBeLessThan(button.bottom + 0.4 * height);
    const low = points.findIndex((p) => p.y === lowest);
    expect(points[low]!.x).toBeLessThan(cx - r);
    // A U, not a V: it turns the same way (anticlockwise) from the start up into the loop, gently
    // at the bottom (a radius of twice the loop's or more).
    const into = nearest(points, plan.loop, 0);
    for (const v of curvatureShare(arrow, 0, into)) expect(v).toBeLessThan(0);
    const bottom = curvatureShare(arrow, low - 2, low + 2);
    for (const v of bottom) expect(Math.abs(v) * r).toBeLessThan(0.5);
  });

  it('one round loop, anticlockwise, at the lead (above the button)', () => {
    expect(r).toBeCloseTo(0.8 * height * plan.scale, 5);
    expect(cy).toBeLessThan(button.top);
    const right = nearest(points, plan.loop, 0);
    const top = nearest(points, plan.loop, -90, right);
    const left = nearest(points, plan.loop, 180, top);
    expect(top).toBeGreaterThan(right);
    expect(left).toBeGreaterThan(top);
  });

  it('the way out of the loop crosses the way in, once, under the loop', () => {
    const crossed = crossings(points);
    expect(crossed).toHaveLength(1);
    expect(crossed[0]!.y).toBeGreaterThan(cy);
    expect(crossed[0]!.x).toBeGreaterThan(cx);
    expect(crossed[0]!.x).toBeLessThan(cx + r);
  });

  it('after the loop, an S up and to the right, into the tip pointing at the bouquet', () => {
    // From the lowest point after the loop's left side.
    const left = nearest(points, plan.loop, 180);
    const lowest = Math.max(...points.slice(left).map((p) => p.y));
    const bottom = points.findIndex((p, i) => i > left && p.y === lowest);
    const after = points.slice(bottom);
    for (let i = 1; i < after.length; i += 1) {
      expect(after[i]!.x).toBeGreaterThanOrEqual(after[i - 1]!.x - 0.01);
      expect(after[i]!.y).toBeLessThanOrEqual(after[i - 1]!.y + 0.01);
    }
    // An S: it bends one way (up), then the other (over to the bouquet).
    const tail = curvatureShare(arrow, bottom + 10, points.length);
    expect(Math.min(...tail) * r).toBeLessThan(-0.3);
    expect(Math.max(...tail) * r).toBeGreaterThan(0.3);
    expect(arrow.tip).toEqual(tip);
    expect(arrow.angle).toBeLessThan(0);
    expect(arrow.angle).toBeGreaterThan(-20);
  });
});

describe('the arc (little room right of the button)', () => {
  const { button, tip } = layouts.en;
  const width = button.right - button.left;
  const plan = planArrow(layouts.en)!;
  const arrow = curlyArrow(plan);
  const { points } = arrow;
  const { cx, cy, r } = plan.loop;

  it('smooth all the way: G1 and G2 at every join, a round loop', () => {
    expectSmooth(plan);
    for (const scale of [0.55, 0.8, 1]) {
      for (const shift of [-0.5, 0, 1]) expectSmooth(arcPlan(button, tip, scale, shift));
    }
  });

  it('leaves the top of the button right of its middle, heading up and to the right', () => {
    const [start, next] = [points[0]!, points[3]!];
    expect(start.y).toBeLessThan(button.top - CLEARANCE_PX);
    expect(start.y).toBeGreaterThan(button.top - 2 * CLEARANCE_PX);
    expect(start.x).toBeGreaterThan(button.left + width / 2);
    expect(start.x).toBeLessThan(button.right);
    expect(next.x).toBeGreaterThan(start.x);
    expect(next.y).toBeLessThan(start.y);
  });

  it('a wide arc up over the lead, bending clockwise all the way into the loop', () => {
    const into = nearest(points, plan.loop, 0);
    for (const v of curvatureShare(arrow, 0, into)) expect(v).toBeGreaterThan(0);
    // Right of the end of the lead's first line (x 861), level with the lead.
    expect(cx - r).toBeGreaterThan(861 + CLEARANCE_PX);
    expect(cy).toBeLessThan(button.top);
  });

  it('one round loop, clockwise: down its right side, under, up its left side', () => {
    const right = nearest(points, plan.loop, 0);
    const bottom = nearest(points, plan.loop, 90, right);
    const left = nearest(points, plan.loop, 180, bottom);
    expect(bottom).toBeGreaterThan(right);
    expect(left).toBeGreaterThan(bottom);
    expect(r).toBeCloseTo(0.6 * (button.bottom - button.top) * plan.scale, 5);
  });

  it('the way out crosses the way in once, at the top of the loop', () => {
    const crossed = crossings(points);
    expect(crossed).toHaveLength(1);
    expect(crossed[0]!.y).toBeLessThan(cy);
  });

  it('then a long sweep up and to the right into the tip at the bouquet', () => {
    const left = nearest(points, plan.loop, 180, nearest(points, plan.loop, 90));
    const after = points.slice(left + 10);
    for (let i = 1; i < after.length; i += 1) {
      expect(after[i]!.x).toBeGreaterThanOrEqual(after[i - 1]!.x - 0.01);
      expect(after[i]!.y).toBeLessThanOrEqual(after[i - 1]!.y + 0.01);
    }
    expect(arrow.tip).toEqual(tip);
    expect(arrow.angle).toBeLessThan(5);
    expect(arrow.angle).toBeGreaterThan(-20);
  });
});

describe('bouquet outline in the desktop stills (#11)', () => {
  // A 3:4 stage 600px tall: the 3:2 still is scaled to the height, its sides cut.
  const stage: Rect = { left: 100, top: 50, right: 550, bottom: 650 };

  it('maps still pixels into the stage like object-cover', () => {
    expect(stillToStage({ x: 900, y: 600 }, stage)).toEqual({ x: 325, y: 350 });
    expect(stillToStage({ x: 0, y: 0 }, stage)).toEqual({ x: 325 - 450, y: 50 });
  });

  it('the cloud reaches about a quarter of the stage height right of its middle', () => {
    expect(HERO_CLOUD_RIGHT).toBeGreaterThan(0.2);
    expect(HERO_CLOUD_RIGHT).toBeLessThan(0.3);
  });

  it('the tip is left of the bouquet, at the flowers on top (upper part of the stage)', () => {
    const at = heroArrowTip(stage);
    expect(at.x).toBeLessThan(325 - 0.08 * 600);
    expect(at.x).toBeGreaterThan(325 - 0.25 * 600);
    expect(at.y).toBeGreaterThan(50 + 0.2 * 600);
    expect(at.y).toBeLessThan(50 + 0.4 * 600);
  });
});
