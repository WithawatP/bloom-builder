import { describe, expect, it } from 'vitest';
import { cubicBezier, easeSoft } from './easing';

describe('cubicBezier', () => {
  it('starts at 0, ends at 1 and is monotonic for ease-soft', () => {
    expect(easeSoft(0)).toBe(0);
    expect(easeSoft(1)).toBe(1);
    let last = 0;
    for (let x = 0.05; x < 1; x += 0.05) {
      const y = easeSoft(x);
      expect(y).toBeGreaterThanOrEqual(last);
      last = y;
    }
    // ease-out: well past the middle at half time.
    expect(easeSoft(0.5)).toBeGreaterThan(0.8);
  });

  it('linear curve is the identity', () => {
    const linear = cubicBezier(0, 0, 1, 1);
    for (const x of [0.1, 0.33, 0.5, 0.9]) expect(linear(x)).toBeCloseTo(x, 4);
  });
});
