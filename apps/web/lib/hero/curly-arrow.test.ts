import { describe, expect, it } from 'vitest';
import { ARROW_HEAD, curlyArrow, curlyPoint } from './curly-arrow';

function pointsOf(line: string) {
  return [...line.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
  }));
}

describe('curly arrow (#11)', () => {
  it('runs from the start to the tip, bowing up from the line', () => {
    expect(curlyPoint(0)).toEqual({ x: 0, y: 0 });
    expect(curlyPoint(1).x).toBeCloseTo(1, 6);
    expect(curlyPoint(1).y).toBeCloseTo(0, 6);
    expect(curlyPoint(0.2).y).toBeGreaterThan(0.05);
    expect(curlyPoint(0.85).y).toBeGreaterThan(0.03);
  });

  it('has exactly one loop half way: the only stretch where it runs backwards', () => {
    const backwards: number[] = [];
    let previous = curlyPoint(0).x;
    for (let i = 1; i <= 400; i += 1) {
      const t = i / 400;
      const { x } = curlyPoint(t);
      if (x < previous) backwards.push(t);
      previous = x;
    }
    expect(backwards.length).toBeGreaterThan(0);
    expect(Math.min(...backwards)).toBeGreaterThan(0.34);
    expect(Math.max(...backwards)).toBeLessThan(0.62);
    // One stretch, not two.
    const gaps = backwards.slice(1).filter((t, i) => t - backwards[i]! > 0.01);
    expect(gaps).toEqual([]);
  });

  it('maps onto the screen between the two ends, the bow above the line (y down)', () => {
    const arrow = curlyArrow({ x: 100, y: 400 }, { x: 600, y: 400 });
    const points = pointsOf(arrow.line);
    expect(points[0]).toEqual({ x: 100, y: 400 });
    expect(arrow.tip.x).toBeCloseTo(600, 0);
    expect(arrow.tip.y).toBeCloseTo(400, 0);
    expect(Math.min(...points.map((p) => p.y))).toBeLessThan(400 - 60);
    expect(Math.max(...points.map((p) => p.y))).toBeLessThanOrEqual(401);
    // Arriving from above the line: pointing right and a little down.
    expect(arrow.angle).toBeGreaterThan(0);
    expect(arrow.angle).toBeLessThan(60);
  });

  it('the head is two strokes from the tip, swept back either side', () => {
    const [a, b] = ARROW_HEAD.map(pointsOf);
    for (const stroke of [a!, b!]) {
      expect(stroke[0]).toEqual({ x: 0, y: 0 });
      expect(stroke[1]!.x).toBeLessThan(-10);
    }
    expect(a![1]!.y).toBeCloseTo(-b![1]!.y, 5);
  });
});
