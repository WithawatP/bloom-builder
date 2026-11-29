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

// The hero at 1440px: the button, and the bouquet's flowers up and to the right of it.
const button: Rect = { left: 350, top: 523, right: 537, bottom: 579 };
const tip = { x: 836, y: 406 };

describe('curly arrow (#11)', () => {
  const plan = planArrow({ button, tip, obstacles: [] })!;
  const arrow = curlyArrow(plan);
  const points = pointsOf(arrow.line);

  it('starts right of the button, a little below its middle, and ends at the tip', () => {
    expect(points[0]!.x).toBeGreaterThan(button.right + CLEARANCE_PX);
    expect(points[0]!.y).toBeGreaterThan((button.top + button.bottom) / 2);
    expect(points[0]!.y).toBeLessThan(button.bottom);
    expect(arrow.tip).toEqual(tip);
    // Leaving the button it rises to the right.
    const early = points[8]!;
    expect(early.x).toBeGreaterThan(points[0]!.x);
    expect(early.y).toBeLessThan(points[0]!.y);
  });

  it('has one tall loop, 1.5–2 times the button, that the line crosses on its way out', () => {
    const height = button.bottom - button.top;
    const loopTop = Math.min(...points.map((p) => p.y));
    const loopBottom = plan.loop.cy + plan.loop.ry;
    expect((loopBottom - loopTop) / height).toBeGreaterThan(1.5);
    expect((loopBottom - loopTop) / height).toBeLessThan(2);
    const crossed = crossings(points);
    expect(crossed).toHaveLength(1);
    // At the bottom of the loop, about half way along.
    expect(crossed[0]!.y).toBeGreaterThan(plan.loop.cy);
    const along = (crossed[0]!.x - points[0]!.x) / (tip.x - points[0]!.x);
    expect(along).toBeGreaterThan(0.35);
    expect(along).toBeLessThan(0.7);
  });

  it('after the loop, runs on almost level to the tip and points at the bouquet', () => {
    const exit = points.filter((p) => p.x > plan.loop.cx + plan.loop.rx * 2);
    expect(exit.length).toBeGreaterThan(20);
    for (const p of exit) expect(Math.abs(p.y - tip.y)).toBeLessThan(12);
    expect(Math.abs(arrow.angle)).toBeLessThan(10);
  });

  it('the head is an open V of two strokes, swept back either side', () => {
    const [a, b] = ARROW_HEAD.map(pointsOf);
    for (const stroke of [a!, b!]) {
      expect(stroke[0]).toEqual({ x: 0, y: 0 });
      expect(Math.hypot(stroke[1]!.x, stroke[1]!.y)).toBeGreaterThanOrEqual(20);
      expect(stroke[1]!.x).toBeLessThan(-15);
    }
    expect(a![1]!.y).toBeCloseTo(-b![1]!.y, 5);
  });

  it('moves the loop off text it would touch', () => {
    // A line of text right where the loop goes by default.
    const text: Rect = {
      left: plan.loop.cx - 30,
      top: plan.loop.cy - 20,
      right: plan.loop.cx + 4,
      bottom: plan.loop.cy + 10,
    };
    expect(hits(arrow.points, [text]).length).toBeGreaterThan(0);
    const moved = planArrow({ button, tip, obstacles: [text, button] })!;
    expect(moved.loop.cx).not.toBe(plan.loop.cx);
    expect(hits(curlyArrow(moved).points, [text, button])).toEqual([]);
  });

  it('no arrow without room for the loop', () => {
    expect(planArrow({ button, tip: { x: button.right + 60, y: 406 }, obstacles: [] })).toBeNull();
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

  it('the tip is left of the bouquet, at the flowers (upper half of the stage)', () => {
    const at = heroArrowTip(stage);
    expect(at.x).toBeLessThan(325 - 0.08 * 600);
    expect(at.x).toBeGreaterThan(325 - 0.25 * 600);
    expect(at.y).toBeGreaterThan(50 + 0.3 * 600);
    expect(at.y).toBeLessThan(50 + 0.5 * 600);
  });
});
