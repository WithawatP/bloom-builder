import { describe, expect, it } from 'vitest';
import { EMPTY_SLOT_FILLERS, FILLER_ANCHORS, FILLER_LENGTH } from './bouquet-layout';
import { bouquetSignature, FILLER_KINDS, fillerPlacements, hashString } from './fillers';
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
    const placements = fillerPlacements(stems([1, 'a'], [3, 'b'], [4, 'c'], [5, 'd']));
    for (const slot of [0, 2] as const) {
      const here = placements.filter((p) => p.slot === slot);
      expect(here).toHaveLength(EMPTY_SLOT_FILLERS[slot].length);
      expect(here.length).toBeGreaterThanOrEqual(2);
      expect(here.length).toBeLessThanOrEqual(3);
    }
    expect(placements.filter((p) => p.slot !== null)).toHaveLength(
      EMPTY_SLOT_FILLERS[0].length + EMPTY_SLOT_FILLERS[2].length,
    );
  });

  it('is deterministic: the same bouquet gets the same greenery, whatever the stem ids', () => {
    const a = stems([1, 'tulip'], [3, 'rose'], [4, 'daisy'], [5, 'tulip']);
    const b = a.map((s, i) => ({ ...s, id: `other-${i}` })).reverse();
    expect(fillerPlacements(b)).toEqual(fillerPlacements(a));
    expect(fillerPlacements(a)).toEqual(fillerPlacements(a));
  });

  it('mixes the three kinds', () => {
    const placements = fillerPlacements(stems([1, 'tulip'], [3, 'rose'], [4, 'daisy'], [5, 'x']));
    const counts = FILLER_KINDS.map((k) => placements.filter((p) => p.kind === k).length);
    expect(Math.min(...counts)).toBeGreaterThan(0);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it('keeps every tip where the layout puts it, sprigs no longer than FILLER_LENGTH', () => {
    const placements = fillerPlacements(stems([1, 'a'], [3, 'b'], [4, 'c'], [5, 'd']));
    for (const p of placements) {
      expect(p.pose.scale).toBeGreaterThan(0.8);
      expect(p.pose.scale).toBeLessThanOrEqual(1);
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

  it('signs a bouquet by flower and slot only', () => {
    expect(bouquetSignature(stems([3, 'b'], [1, 'a']))).toBe('1:a|3:b');
    expect(hashString('1:a|3:b')).toBe(hashString('1:a|3:b'));
    expect(hashString('1:a|3:b')).not.toBe(hashString('1:a|3:c'));
  });
});
