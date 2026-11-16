import { describe, expect, it } from 'vitest';
import {
  ALL_SPOTS,
  angleOf,
  CONE,
  HEAD_HEIGHT,
  innerRadiusAt,
  LARGE_HEADS,
  mouthHeightAt,
  SMALL_HEADS,
  STEM_LENGTH,
  STEM_RADIUS,
  stemPose,
} from './bouquet-layout';
import { SMALL_LAYOUTS, type Spot } from './slots';

const name = (spot: Spot) =>
  spot.size === 'large' ? `large ${spot.slot}` : `small ${spot.position}`;
const cases = ALL_SPOTS.map((spot) => [name(spot), spot] as const);
/** Rows whose heads sit a little inside the mouth (the top row may reach the edge). */
const isFrontRow = (spot: Spot) =>
  spot.size === 'large' ? spot.slot >= 3 : spot.position === 'bottom';

/** Points along the stem, bottom to head. */
function stemPoints(spot: Spot, steps = 60) {
  const { bottom, direction } = stemPose(spot);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const d = (i / steps) * STEM_LENGTH;
    return {
      x: bottom.x + direction.x * d,
      y: bottom.y + direction.y * d,
      z: bottom.z + direction.z * d,
    };
  });
}

describe('bouquet layout', () => {
  it('derives one stem length that fits every spot', () => {
    expect(STEM_LENGTH).toBeGreaterThan(0.1);
    expect(STEM_LENGTH).toBeLessThan(0.25);
    for (const spot of ALL_SPOTS) {
      const { bottom, head } = stemPose(spot);
      expect(Math.hypot(head.x - bottom.x, head.y - bottom.y, head.z - bottom.z)).toBeCloseTo(
        STEM_LENGTH,
      );
    }
  });

  it.each(cases)('%s: no point of the stem is below the neck of the cone', (_name, spot) => {
    const cone = CONE[spot.size];
    for (const p of stemPoints(spot)) expect(p.y).toBeGreaterThan(cone.neckY);
  });

  it.each(cases)('%s: the stem stays inside the paper up to the mouth', (_name, spot) => {
    const cone = CONE[spot.size];
    for (const p of stemPoints(spot)) {
      const angle = angleOf(p.x, p.z);
      if (p.y > mouthHeightAt(cone, angle)) break;
      expect(Math.hypot(p.x, p.z) + STEM_RADIUS).toBeLessThan(innerRadiusAt(cone, p.y, angle));
    }
  });

  it.each(cases)('%s: the head sits in the mouth of the paper', (_name, spot) => {
    const cone = CONE[spot.size];
    const { head } = stemPose(spot);
    const edge = mouthHeightAt(cone, angleOf(head.x, head.z));
    // Shows above the paper edge by at most one head height…
    expect(head.y + HEAD_HEIGHT - edge).toBeLessThanOrEqual(HEAD_HEIGHT + 1e-9);
    if (isFrontRow(spot)) {
      // …and the front rows start a little below it (but are not buried).
      expect(head.y).toBeLessThan(edge);
      expect(edge - head.y).toBeLessThan(0.03);
    }
  });

  it('the back paper is taller than the top row of flowers', () => {
    const topRow = (heads: { y: number }[]) => Math.max(...heads.map((h) => h.y + HEAD_HEIGHT));
    expect(CONE.large.backdropY).toBeGreaterThan(
      topRow([LARGE_HEADS[0], LARGE_HEADS[1], LARGE_HEADS[2]]),
    );
    expect(CONE.small.backdropY).toBeGreaterThan(topRow(Object.values(SMALL_HEADS)));
    // The small wrap is one sheet: its backdrop is the back of the mouth.
    expect(CONE.small.backdropY).toBeCloseTo(mouthHeightAt(CONE.small, Math.PI));
  });

  it('balances the small bouquet left and right', () => {
    expect(SMALL_HEADS.topLeft.x).toBeCloseTo(-SMALL_HEADS.topRight.x);
    expect(SMALL_HEADS.topLeft.y).toBe(SMALL_HEADS.topRight.y);
    expect(SMALL_HEADS.topLeft.z).toBe(SMALL_HEADS.topRight.z);
    for (const layout of Object.values(SMALL_LAYOUTS)) {
      const x = layout.reduce((sum, position) => sum + SMALL_HEADS[position].x, 0);
      expect(x).toBeCloseTo(0);
    }
    // Mirrored spins too, so a flower with a face looks the same way on both sides.
    const spin = (position: 'topLeft' | 'topRight') => stemPose({ size: 'small', position }).spin;
    expect(spin('topLeft')).toBeCloseTo(-spin('topRight'));
  });

  it('steps the large bouquet: top row highest and furthest back, bottom lowest and in front', () => {
    const top = [LARGE_HEADS[0], LARGE_HEADS[1], LARGE_HEADS[2]];
    const middle = [LARGE_HEADS[3], LARGE_HEADS[4]];
    const bottom = LARGE_HEADS[5];
    for (const t of top) {
      for (const m of middle) {
        expect(t.y).toBeGreaterThan(m.y);
        expect(t.z).toBeLessThan(m.z);
        expect(m.y).toBeGreaterThan(bottom.y);
        expect(m.z).toBeLessThan(bottom.z);
      }
    }
  });

  it('slants the mouth: the back edge is higher than the front', () => {
    for (const cone of [CONE.large, CONE.small]) {
      expect(mouthHeightAt(cone, Math.PI)).toBeGreaterThan(mouthHeightAt(cone, 0));
    }
  });

  it('pinches the large cone at the neck (the tail flares below the bow)', () => {
    const { large } = CONE;
    expect(innerRadiusAt(large, large.bottomY, 0)).toBeGreaterThan(
      innerRadiusAt(large, large.neckY, 0),
    );
  });
});
