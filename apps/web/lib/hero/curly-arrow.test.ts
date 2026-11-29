import { describe, expect, it } from 'vitest';
import {
  ARROW_HEAD,
  CLEARANCE_PX,
  curlyArrow,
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

// The hero at 1920px (Thai): the button, and the flowers on top of the bouquet up to the right.
const button: Rect = { left: 206, top: 445, right: 393, bottom: 501 };
const tip = { x: 781, y: 272 };
const height = button.bottom - button.top;

describe('curly arrow (#11, round 3)', () => {
  const plan = planArrow({ button, tip, obstacles: [] })!;
  const arrow = curlyArrow(plan);
  const { points } = arrow;
  const { cx, cy, r } = plan.loop;

  it('is smooth Béziers all the way: cubic segments, no corner anywhere', () => {
    expect(arrow.line).toMatch(/^M[\d. -]+( C[\d. -]+)+$/);
    expect(sharpestTurn(points)).toBeLessThan(12);
  });

  it('leaves the button at its middle, dips a little below it, then curves up to the right', () => {
    expect(points[0]!.x).toBeGreaterThan(button.right + CLEARANCE_PX);
    expect(points[0]!.y).toBeCloseTo((button.top + button.bottom) / 2, 5);
    const lowest = Math.max(...points.map((p) => p.y));
    expect(lowest).toBeGreaterThan(button.bottom);
    expect(lowest).toBeLessThan(button.bottom + 0.3 * height);
    const low = points.find((p) => p.y === lowest)!;
    expect(low.x).toBeGreaterThan(points[0]!.x);
    expect(low.x).toBeLessThan(cx - r);
  });

  it('one round loop, anticlockwise, about the lead (above the button)', () => {
    expect(plan.scale).toBeGreaterThanOrEqual(1);
    expect(r).toBeCloseTo(0.8 * height * plan.scale, 5);
    expect(cy).toBeLessThan(button.top);
    // A circle, not an oval: most of a full turn lies exactly r from its centre.
    expect(onCircle(points, plan.loop).length * 3).toBeGreaterThan(2 * Math.PI * r * 0.8);
    // Anticlockwise on screen: up its right side, over the top, down its left side.
    const right = points.findIndex((p) => p.x > cx + r - 0.5 && Math.abs(p.y - cy) < 2);
    const top = points.findIndex((p) => p.y < cy - r + 0.5);
    const left = points.findIndex((p, i) => i > top && p.x < cx - r + 0.5);
    expect(right).toBeGreaterThan(0);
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

  it('after the loop, a vertical S up and to the right, into the tip pointing at the bouquet', () => {
    const bottom = points.findIndex(
      (p, i) => i > points.length / 2 && Math.abs(p.x - cx) < 1.5 && p.y > cy,
    );
    expect(bottom).toBeGreaterThan(0);
    const after = points.slice(bottom);
    // Never back to the left, never back down.
    for (let i = 1; i < after.length; i += 1) {
      expect(after[i]!.x).toBeGreaterThanOrEqual(after[i - 1]!.x - 0.01);
      expect(after[i]!.y).toBeLessThanOrEqual(after[i - 1]!.y + 0.01);
    }
    // Its middle runs straight up at the upright, and it is taller than it is wide there.
    expect(after.filter((p) => Math.abs(p.x - plan.riseX) < 1).length).toBeGreaterThan(2);
    expect(after[0]!.y - tip.y).toBeGreaterThan(tip.x - plan.riseX);
    expect(arrow.tip).toEqual(tip);
    expect(arrow.angle).toBeLessThan(0);
    expect(arrow.angle).toBeGreaterThan(-20);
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
    expect(arrow.headScale).toBe(1);
  });

  it('closer to the bouquet: the whole drawing smaller, the same shape', () => {
    const near = { x: button.right + 230, y: tip.y };
    const small = planArrow({ button, tip: near, obstacles: [] })!;
    expect(small.scale).toBeLessThan(0.8);
    expect(small.loop.r / small.scale).toBeCloseTo(r / plan.scale, 5);
    const drawn = curlyArrow(small);
    expect(drawn.tip).toEqual(near);
    expect(crossings(drawn.points)).toHaveLength(1);
    expect(sharpestTurn(drawn.points)).toBeLessThan(15);
    expect(onCircle(drawn.points, small.loop).length * 3).toBeGreaterThan(
      2 * Math.PI * small.loop.r * 0.8,
    );
  });

  it('moves the loop off text it would touch', () => {
    // A line of text right where the loop goes by default.
    const text: Rect = { left: cx - 30, top: cy - 20, right: cx + 4, bottom: cy + 10 };
    expect(hits(points, [text]).length).toBeGreaterThan(0);
    const moved = planArrow({ button, tip, obstacles: [text, button] })!;
    expect(moved.loop.cx).not.toBe(cx);
    expect(hits(curlyArrow(moved).points, [text, button])).toEqual([]);
  });

  it('no arrow without room for it', () => {
    expect(planArrow({ button, tip: { x: button.right + 100, y: 272 }, obstacles: [] })).toBeNull();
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
