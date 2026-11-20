import { describe, expect, it } from 'vitest';
import {
  ALL_SPOTS,
  angleOf,
  CONE,
  edgeCorners,
  EMPTY_SLOT_FILLERS,
  FILLER_ANCHORS,
  FILLER_LEAF_START,
  FILLER_LENGTH,
  FILLER_RADIUS,
  FILLER_WALL_MARGIN,
  type FillerAnchor,
  fillerPose,
  frontViewX,
  headCentre,
  HEAD_HEIGHT,
  HEAD_RADIUS,
  innerRadiusAt,
  LARGE_HEADS,
  LARGE_LAYOUT_VARIANT,
  LEAF_ZONE,
  mouthHeightAt,
  mouthLowY,
  SMALL_HEADS,
  STEM_LENGTH,
  STEM_RADIUS,
  stemPose,
} from './bouquet-layout';
import { type BouquetSize, SLOTS, type SlotIndex, SMALL_LAYOUTS, type Spot } from './slots';

const name = (spot: Spot) =>
  spot.size === 'large' ? `large ${spot.slot}` : `small ${spot.position}`;
const cases = ALL_SPOTS.map((spot) => [name(spot), spot] as const);
/** Rows in the front V: front and middle of the large bouquet; the small one's front, and its lone centre flower. */
const isFrontRow = (spot: Spot) =>
  spot.size === 'large' ? spot.slot >= 3 : spot.position === 'bottom' || spot.position === 'center';
/**
 * The top centre once it stands over the front half (both M6.4 variants): seen from the front it
 * rises over the V, behind the bottom head.
 */
const isCrown = (spot: Spot) =>
  spot.size === 'large' &&
  spot.slot === 1 &&
  Math.abs(angleOf(LARGE_HEADS[1].x, LARGE_HEADS[1].z)) < Math.PI / 2;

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
    if (isCrown(spot)) {
      // The top centre rises over the front V; its stem above the edge runs behind the bottom head
      // (or the greenery of an empty bottom slot), so no bare stem shows from the front.
      const bottom = headCentre({ size: 'large', slot: 5 });
      for (const p of stemPoints(spot)) {
        if (p.y <= mouthHeightAt(cone, 0) + 0.01) continue;
        expect(p.z).toBeLessThan(bottom.z);
        expect(Math.abs(p.x - bottom.x)).toBeLessThan(HEAD_RADIUS);
        expect(Math.abs(p.y - bottom.y)).toBeLessThan(HEAD_RADIUS);
      }
    } else if (isFrontRow(spot)) {
      // The rows in the V may rise past the edge to show whole, but the bare stem that shows is
      // short enough for the flower's own leaves to cover…
      expect(head.y - edge).toBeLessThanOrEqual(LEAF_ZONE);
      // …and they are not buried either: the large bouquet's show whole through the front V
      // (tested below; at their own angle the side wall may stand higher), the small one's
      // front head starts just under its edge.
      if (spot.size === 'small') expect(edge - head.y).toBeLessThan(0.03);
    } else {
      // The back rows stand inside the paper, the backdrop rising behind them.
      expect(head.y).toBeLessThan(edge);
    }
  });

  it.each([3, 4, 5] as const)('large %s: shows whole through the front V', (slot) => {
    const cone = CONE.large;
    const { head } = stemPose({ size: 'large', slot });
    // The front half of the edge, seen from the front, where it passes in front of the head.
    let lo = -Math.PI / 2;
    let hi = Math.PI / 2;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (frontViewX(cone, mid, mouthHeightAt(cone, mid)) < head.x) lo = mid;
      else hi = mid;
    }
    expect(mouthHeightAt(cone, lo)).toBeLessThanOrEqual(head.y);
  });

  it.each(['large', 'small'] as const)(
    '%s: the front of the edge is a V with straight arms, seen from the front',
    (size) => {
      const cone = CONE[size];
      const { front, sides } = cone.edge;
      expect(Math.abs(front.angle)).toBeLessThanOrEqual(0.3);
      const bottom = { x: frontViewX(cone, front.angle, front.y), y: front.y };
      for (const [sideAngle, sideY] of [
        [-Math.PI / 2, sides.left],
        [Math.PI / 2, sides.right],
      ] as const) {
        const top = { x: frontViewX(cone, sideAngle, sideY), y: sideY };
        const length = Math.hypot(top.x - bottom.x, top.y - bottom.y);
        let previous = -Infinity;
        for (let k = 0; k <= 60; k++) {
          const a = front.angle + ((sideAngle - front.angle) * k) / 60;
          const y = mouthHeightAt(cone, a);
          const x = frontViewX(cone, a, y);
          // Off the straight arm by under 5 mm…
          const off =
            Math.abs((top.x - bottom.x) * (bottom.y - y) - (bottom.x - x) * (top.y - bottom.y)) /
            length;
          expect(off).toBeLessThan(0.005);
          // …and rising all the way from the bottom of the V to the side.
          expect(y).toBeGreaterThanOrEqual(previous);
          previous = y;
        }
      }
      // The bottom of the V is the lowest point of the whole edge.
      for (let d = 0; d < 360; d += 1) {
        expect(mouthHeightAt(cone, (d * Math.PI) / 180)).toBeGreaterThanOrEqual(mouthLowY(cone));
      }
    },
  );

  it('large: the back rises in an uneven M, its valley still behind the flowers', () => {
    const { back } = CONE.large.edge;
    const points = back.filter((p) => p.y >= CONE.large.backdropY);
    const valleys = back.filter((p) => p.y < CONE.large.backdropY);
    expect(points).toHaveLength(2);
    expect(valleys).toHaveLength(1);
    expect(points[0]!.y).not.toBeCloseTo(points[1]!.y);
    const topBase = Math.max(...Object.values(LARGE_HEADS).map((h) => h.y));
    expect(valleys[0]!.y).toBeGreaterThanOrEqual(topBase + HEAD_HEIGHT / 2);
    // The valley lies between the two points, going round the back.
    const round = (a: number) => (a > 0 ? a : a + 2 * Math.PI);
    const [a0, a1] = points.map((p) => round(p.angle)).sort((p, q) => p - q);
    expect(round(valleys[0]!.angle)).toBeGreaterThan(a0!);
    expect(round(valleys[0]!.angle)).toBeLessThan(a1!);
    // Continuous all the way round, sides included.
    for (const corner of edgeCorners(CONE.large)) {
      expect(mouthHeightAt(CONE.large, corner.angle)).toBeCloseTo(corner.y, 6);
    }
  });

  it.each(cases)('%s: the head clears the paper wall below the edge', (_name, spot) => {
    // The head as a HEAD_RADIUS sphere on its base (the guide the Blender models are built
    // against): wherever it is lower than the edge, it stays inside the cone.
    const cone = CONE[spot.size];
    const { head, direction } = stemPose(spot);
    const c = {
      x: head.x + (direction.x * HEAD_HEIGHT) / 2,
      y: head.y + (direction.y * HEAD_HEIGHT) / 2,
      z: head.z + (direction.z * HEAD_HEIGHT) / 2,
    };
    const n = 400;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const v = 1 - (2 * (i + 0.5)) / n;
      const ring = Math.sqrt(1 - v * v);
      const p = {
        x: c.x + Math.cos(golden * i) * ring * HEAD_RADIUS,
        y: c.y + v * HEAD_RADIUS,
        z: c.z + Math.sin(golden * i) * ring * HEAD_RADIUS,
      };
      const angle = angleOf(p.x, p.z);
      if (p.y > mouthHeightAt(cone, angle)) continue;
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(innerRadiusAt(cone, p.y, angle) + 0.001);
    }
  });

  it('heads that share a bouquet overlap by at most 40% of their radius', () => {
    // Pairs that can be in the bouquet together: any two large slots; small positions that share
    // a layout.
    const pairs: [Spot, Spot][] = [];
    const large = ALL_SPOTS.filter((s) => s.size === 'large');
    for (let i = 0; i < large.length; i++) {
      for (let j = i + 1; j < large.length; j++) pairs.push([large[i]!, large[j]!]);
    }
    for (const layout of Object.values(SMALL_LAYOUTS)) {
      for (let i = 0; i < layout.length; i++) {
        for (let j = i + 1; j < layout.length; j++) {
          pairs.push([
            { size: 'small', position: layout[i]! },
            { size: 'small', position: layout[j]! },
          ]);
        }
      }
    }
    for (const [a, b] of pairs) {
      const p = headCentre(a);
      const q = headCentre(b);
      const gap = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      expect(gap, `${name(a)} – ${name(b)}`).toBeGreaterThanOrEqual(1.6 * HEAD_RADIUS);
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
    const corners = [LARGE_HEADS[0], LARGE_HEADS[2]];
    const middle = [LARGE_HEADS[3], LARGE_HEADS[4]];
    const bottom = LARGE_HEADS[5];
    const crown = LARGE_HEADS[1];
    for (const m of middle) {
      expect(m.y).toBeGreaterThan(bottom.y);
      expect(m.z).toBeLessThan(bottom.z);
      for (const t of corners) {
        expect(t.y).toBeGreaterThan(m.y);
        expect(t.z).toBeLessThan(m.z);
      }
      // The top centre is above the middle row in both variants.
      expect(crown.y).toBeGreaterThan(m.y);
    }
    if (LARGE_LAYOUT_VARIANT === 'A') {
      // A: the top centre stays behind the middle row, dropped into the middle of the ring.
      expect(crown.z).toBeLessThan(Math.min(...middle.map((m) => m.z)));
    } else {
      // B (dome): the crown is the highest head and the nearest to the camera of the upper
      // flowers; the top corners lean a little in towards it.
      const top = (h: { y: number }) => h.y + HEAD_HEIGHT;
      for (const h of [...corners, ...middle, bottom]) expect(top(crown)).toBeGreaterThan(top(h));
      for (const h of [...corners, ...middle]) expect(crown.z).toBeGreaterThan(h.z);
      expect(crown.z).toBeLessThan(bottom.z);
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

describe('filler greenery', () => {
  /** Every sprig that can show, with the head spots it shares the bouquet with. */
  const sprigs: { label: string; size: BouquetSize; anchor: FillerAnchor; heads: Spot[] }[] = [
    ...FILLER_ANCHORS.large.map((anchor) => ({
      label: `large ${anchor.id}`,
      size: 'large' as const,
      anchor,
      heads: SLOTS.map((slot): Spot => ({ size: 'large', slot })),
    })),
    ...FILLER_ANCHORS.small.map((anchor) => ({
      label: `small ${anchor.id}`,
      size: 'small' as const,
      anchor,
      heads: Object.keys(SMALL_HEADS).map((position): Spot => ({
        size: 'small',
        position: position as keyof typeof SMALL_HEADS,
      })),
    })),
    ...SLOTS.flatMap((empty) =>
      EMPTY_SLOT_FILLERS[empty].map((anchor) => ({
        label: `large ${anchor.id}`,
        size: 'large' as const,
        anchor,
        heads: SLOTS.filter((slot) => slot !== empty).map((slot): Spot => ({
          size: 'large',
          slot,
        })),
      })),
    ),
  ];
  const sprigCases = sprigs.map((s) => [s.label, s] as const);

  /** Points on the sprig's axis from `from` (share of its length) to the tip. */
  function axis(size: BouquetSize, anchor: FillerAnchor, from = 0, steps = 40) {
    const { bottom, direction } = fillerPose(size, anchor);
    return Array.from({ length: steps + 1 }, (_, i) => {
      const d = (from + ((1 - from) * i) / steps) * FILLER_LENGTH;
      return {
        x: bottom.x + direction.x * d,
        y: bottom.y + direction.y * d,
        z: bottom.z + direction.z * d,
      };
    });
  }

  it('has 5–7 sprigs round a large bouquet, 3–4 round a small one, 2–3 per empty slot', () => {
    expect(FILLER_ANCHORS.large.length).toBeGreaterThanOrEqual(5);
    expect(FILLER_ANCHORS.large.length).toBeLessThanOrEqual(7);
    expect(FILLER_ANCHORS.small.length).toBeGreaterThanOrEqual(3);
    expect(FILLER_ANCHORS.small.length).toBeLessThanOrEqual(4);
    for (const slot of SLOTS) {
      const n = EMPTY_SLOT_FILLERS[slot as SlotIndex].length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(3);
    }
  });

  it.each(sprigCases)('%s: the stem stays above the neck and inside the paper', (_l, s) => {
    const cone = CONE[s.size];
    for (const p of axis(s.size, s.anchor)) {
      expect(p.y).toBeGreaterThan(cone.neckY);
      const angle = angleOf(p.x, p.z);
      if (p.y > mouthHeightAt(cone, angle)) continue;
      expect(Math.hypot(p.x, p.z) + STEM_RADIUS).toBeLessThan(innerRadiusAt(cone, p.y, angle));
    }
  });

  it.each(sprigCases)('%s: the leaves stay in the mouth, clear of the paper wall', (_l, s) => {
    const cone = CONE[s.size];
    for (const p of axis(s.size, s.anchor, FILLER_LEAF_START)) {
      const angle = angleOf(p.x, p.z);
      // Within FILLER_RADIUS of the axis: the widest the leaves reach, on the wall's side.
      if (p.y + FILLER_RADIUS > mouthHeightAt(cone, angle) + FILLER_RADIUS) continue;
      expect(Math.hypot(p.x, p.z) + FILLER_RADIUS + FILLER_WALL_MARGIN).toBeLessThanOrEqual(
        innerRadiusAt(cone, p.y, angle),
      );
    }
  });

  it.each(sprigCases)(
    '%s: the tip is below the middle of the heads it stands beside or in front of',
    (_l, s) => {
      for (const spot of s.heads) {
        const c = headCentre(spot);
        const t = s.anchor.tip;
        if (Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z) > 0.075) continue;
        // A sprig behind a head's centre (greenery showing over or beside it) cannot cover its
        // face, the front half of the head.
        if (t.z < c.z) continue;
        expect(t.y, name(spot)).toBeLessThan(c.y);
      }
    },
  );

  it.each(sprigCases)('%s: never over a face seen from the front', (_l, s) => {
    for (const spot of s.heads) {
      const c = headCentre(spot);
      const t = s.anchor.tip;
      // A sprig in front of a head, overlapping it seen from the front, stays under its lower
      // half (its leaves may tuck under the head, never across the face).
      if (t.z <= c.z || Math.abs(t.x - c.x) >= HEAD_RADIUS + FILLER_RADIUS / 2) continue;
      expect(t.y, name(spot)).toBeLessThan(c.y - HEAD_RADIUS / 2);
    }
  });
});
