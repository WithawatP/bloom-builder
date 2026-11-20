import { describe, expect, it } from 'vitest';
import { EMPTY_SLOT_FILLERS, FILLER_ANCHORS, FILLER_LENGTH } from './bouquet-layout';
import { FILLER_KINDS, fillerPlacements, hashString } from './fillers';
import type { SlotIndex } from './slots';
import type { BouquetStem } from './types';

const stems = (...slots: [SlotIndex, string][]): BouquetStem[] =>
  slots.map(([slot, flowerId], i) => ({ id: `stem-${i}`, flowerId, slot }));

describe('filler greenery placement', () => {
  it('adds nothing to an empty bouquet', () => {
    expect(fillerPlacements([])).toEqual([]);
  });

  it('puts sprigs round the heads of every bouquet, small and large', () => {
    const small = fillerPlacements(stems([1, 'tulip']));
    expect(small.map((p) => p.size)).toEqual(FILLER_ANCHORS.small.map(() => 'small'));
    const full = fillerPlacements(
      stems([0, 'a'], [1, 'b'], [2, 'c'], [3, 'd'], [4, 'e'], [5, 'f']),
    );
    expect(full).toHaveLength(FILLER_ANCHORS.large.length);
    expect(full.every((p) => p.slot === null)).toBe(true);
  });

  it('fills each empty large slot with its 2–3 sprigs', () => {
    const placements = fillerPlacements(stems([3, 'a'], [0, 'b'], [1, 'c'], [5, 'd']));
    for (const slot of [2, 4] as const) {
      const here = placements.filter((p) => p.slot === slot);
      expect(here).toHaveLength(EMPTY_SLOT_FILLERS[slot].length);
      expect(here.length).toBeGreaterThanOrEqual(2);
      expect(here.length).toBeLessThanOrEqual(3);
    }
    expect(placements.filter((p) => p.slot !== null)).toHaveLength(
      EMPTY_SLOT_FILLERS[2].length + EMPTY_SLOT_FILLERS[4].length,
    );
  });

  it('is deterministic: the same bouquet gets the same greenery, whatever the stem ids', () => {
    const a = stems([3, 'tulip'], [0, 'rose'], [1, 'daisy'], [5, 'tulip']);
    const b = a.map((s, i) => ({ ...s, id: `other-${i}` })).reverse();
    expect(fillerPlacements(b)).toEqual(fillerPlacements(a));
    expect(fillerPlacements(a)).toEqual(fillerPlacements(a));
  });

  it('mixes the three kinds', () => {
    const placements = fillerPlacements(stems([3, 'tulip'], [0, 'rose'], [1, 'daisy'], [5, 'x']));
    const counts = FILLER_KINDS.map((k) => placements.filter((p) => p.kind === k).length);
    expect(Math.min(...counts)).toBeGreaterThan(0);
  });

  it('adding or removing one stem only changes the sprigs next to its slot', () => {
    const five = stems([3, 'tulip'], [0, 'rose'], [1, 'daisy'], [5, 'tulip'], [2, 'lily']);
    const six = [...five, { id: 'new', flowerId: 'peony', slot: 4 as SlotIndex }];
    const before = new Map(fillerPlacements(five).map((p) => [p.key.split(':')[0], p]));
    const after = fillerPlacements(six);
    const touched = (id: string) =>
      [...FILLER_ANCHORS.large, ...EMPTY_SLOT_FILLERS[4]]
        .find((a) => a.id === id)!
        .near.includes('large-4');
    for (const p of after) {
      const id = p.key.split(':')[0]!;
      if (touched(id)) continue;
      expect(p, id).toEqual(before.get(id));
    }
    // The empty slot's own sprigs are gone.
    expect(after.some((p) => p.slot === 4)).toBe(false);
  });

  it('keeps every tip where the layout puts it, sprigs no longer than their anchor allows', () => {
    const placements = fillerPlacements(stems([3, 'a'], [0, 'b'], [1, 'c'], [5, 'd']));
    for (const p of placements) {
      const anchor0 = [...FILLER_ANCHORS.large, ...Object.values(EMPTY_SLOT_FILLERS).flat()].find(
        (a) => p.key.startsWith(`${a.id}:`),
      )!;
      expect(p.pose.scale / (anchor0.scale ?? 1)).toBeGreaterThan(0.8);
      expect(p.pose.scale / (anchor0.scale ?? 1)).toBeLessThanOrEqual(1);
      const tip = {
        x: p.pose.bottom.x + p.pose.direction.x * FILLER_LENGTH * p.pose.scale,
        y: p.pose.bottom.y + p.pose.direction.y * FILLER_LENGTH * p.pose.scale,
        z: p.pose.bottom.z + p.pose.direction.z * FILLER_LENGTH * p.pose.scale,
      };
      const anchor = [...FILLER_ANCHORS.large, ...Object.values(EMPTY_SLOT_FILLERS).flat()].find(
        (a) => p.key.startsWith(`${a.id}:`),
      )!;
      expect(tip.x).toBeCloseTo(anchor.tip.x, 6);
      expect(tip.y).toBeCloseTo(anchor.tip.y, 6);
      expect(tip.z).toBeCloseTo(anchor.tip.z, 6);
    }
  });

  it('hashes strings stably', () => {
    expect(hashString('1:a|3:b')).toBe(hashString('1:a|3:b'));
    expect(hashString('1:a|3:b')).not.toBe(hashString('1:a|3:c'));
  });
});
