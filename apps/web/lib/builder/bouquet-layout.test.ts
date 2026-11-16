import { describe, expect, it } from 'vitest';
import {
  angleOf,
  CONE,
  HEAD_RADIUS,
  innerRadiusAt,
  LARGE_HEADS,
  mouthHeightAt,
  STEM_LENGTH,
  STEM_RADIUS,
  stemPose,
} from './bouquet-layout';
import { SLOTS, type Spot } from './slots';

const allSpots: Spot[] = [
  ...SLOTS.map((slot) => ({ size: 'large' as const, slot })),
  ...(['center', 'topLeft', 'topRight', 'bottom'] as const).map((position) => ({
    size: 'small' as const,
    position,
  })),
];
const name = (spot: Spot) =>
  spot.size === 'large' ? `large ${spot.slot}` : `small ${spot.position}`;

describe('bouquet layout', () => {
  it.each(allSpots.map((spot) => [name(spot), spot] as const))(
    '%s: the stem stays inside the paper from its bottom to the mouth',
    (_name, spot) => {
      const cone = CONE[spot.size];
      const { bottom, direction, head } = stemPose(spot);
      expect(bottom.y).toBeGreaterThanOrEqual(cone.bottomY);
      for (let i = 0; i <= 60; i++) {
        const d = (i / 60) * STEM_LENGTH;
        const x = bottom.x + direction.x * d;
        const y = bottom.y + direction.y * d;
        const z = bottom.z + direction.z * d;
        const angle = angleOf(x, z);
        if (y > mouthHeightAt(cone, angle)) break;
        expect(Math.hypot(x, z) + STEM_RADIUS).toBeLessThan(innerRadiusAt(cone, y, angle));
      }
      // The head sits above the paper edge in its direction.
      expect(head.y - HEAD_RADIUS * 0.8).toBeGreaterThan(
        mouthHeightAt(cone, angleOf(head.x, head.z)),
      );
    },
  );

  it('stems are exactly STEM_LENGTH from bottom to head', () => {
    for (const spot of allSpots) {
      const { bottom, head } = stemPose(spot);
      expect(Math.hypot(head.x - bottom.x, head.y - bottom.y, head.z - bottom.z)).toBeCloseTo(
        STEM_LENGTH,
      );
    }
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

  it('pinches the large cone at the neck (tail flares below the bow)', () => {
    const { large } = CONE;
    expect(innerRadiusAt(large, large.bottomY, 0)).toBeGreaterThan(
      innerRadiusAt(large, large.neckY, 0),
    );
    expect(large.ribbonY).toBe(large.neckY);
  });
});
