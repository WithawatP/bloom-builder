import { themeMotion } from '@bloom-builder/shared';

/**
 * CSS `cubic-bezier(x1, y1, x2, y2)` as a function of progress (0–1), for animations driven from
 * JavaScript (numbers, charts) so they move like the CSS ones (DESIGN.md §8 motion tokens).
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const coord = (t: number, a: number, b: number) =>
    3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  const slope = (t: number, a: number, b: number) =>
    3 * (1 - t) * (1 - t) * a + 6 * (1 - t) * t * (b - a) + 3 * t * t * (1 - b);
  return (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // Newton–Raphson on x(t) = x, then bisection if the slope is too flat.
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = coord(t, x1, x2) - x;
      if (Math.abs(error) < 1e-5) return coord(t, y1, y2);
      const d = slope(t, x1, x2);
      if (Math.abs(d) < 1e-6) break;
      t -= error / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 30; i++) {
      const value = coord(t, x1, x2);
      if (Math.abs(value - x) < 1e-5) break;
      if (value < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return coord(t, y1, y2);
  };
}

/** The default curve (`ease-soft`). */
export const easeSoft = cubicBezier(...themeMotion.ease);

/** A motion token's duration in ms. */
export const motionMs = (token: keyof typeof themeMotion.durationMs): number =>
  themeMotion.durationMs[token];
