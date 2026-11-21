import { FILL_ORDER, MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import { planCardDrop } from './card-drop';
import type { SlotIndex } from './slots';
import type { BouquetStem } from './types';

const tulip = { id: 'tulip', sellableStock: 20 };
const rose = { id: 'rose', sellableStock: 20 };

function stem(id: string, flowerId: string, slot: SlotIndex): BouquetStem {
  return { id, flowerId, slot };
}

/** Four stems in the first four slots of the fill order. */
const four = FILL_ORDER.slice(0, 4).map((slot, i) => stem(`s${i}`, 'tulip', slot));
const emptySlotsOfFour = FILL_ORDER.slice(4);

describe('planCardDrop', () => {
  it('on an empty slot: adds the stem there', () => {
    const slot = emptySlotsOfFour[1]!;
    expect(planCardDrop(four, rose, { kind: 'slot', slot })).toEqual({ kind: 'add', slot });
  });

  it('anywhere else on the bouquet: the next free slot of the fill order', () => {
    expect(planCardDrop(four, rose, { kind: 'bouquet' })).toEqual({
      kind: 'add',
      slot: emptySlotsOfFour[0],
    });
    expect(planCardDrop([], rose, { kind: 'bouquet' })).toEqual({
      kind: 'add',
      slot: FILL_ORDER[0],
    });
  });

  it('outside the bouquet: cancelled', () => {
    expect(planCardDrop(four, rose, null)).toEqual({ kind: 'cancel' });
  });

  it('on a stem: replaces it in its slot', () => {
    const target = four[2]!;
    expect(planCardDrop(four, rose, { kind: 'stem', stemId: target.id })).toEqual({
      kind: 'replace',
      stemId: target.id,
      slot: target.slot,
    });
  });

  it('on a slot taken meanwhile: replaces the stem in it', () => {
    const target = four[1]!;
    expect(planCardDrop(four, rose, { kind: 'slot', slot: target.slot })).toEqual({
      kind: 'replace',
      stemId: target.id,
      slot: target.slot,
    });
  });

  it('on a stem of the same flower: nothing to do', () => {
    expect(planCardDrop(four, tulip, { kind: 'stem', stemId: 's0' })).toEqual({ kind: 'cancel' });
  });

  it('full bouquet: a new stem is refused, replacing one is still allowed', () => {
    const full = FILL_ORDER.map((slot, i) => stem(`f${i}`, 'tulip', slot));
    expect(full).toHaveLength(MAX_STEMS_PER_BOUQUET);
    expect(planCardDrop(full, rose, { kind: 'bouquet' })).toEqual({
      kind: 'blocked',
      reason: 'bouquet_full',
    });
    expect(planCardDrop(full, rose, { kind: 'stem', stemId: 'f3' })).toEqual({
      kind: 'replace',
      stemId: 'f3',
      slot: full[3]!.slot,
    });
  });

  it('respects the stock left, like a click', () => {
    const lastRose = { id: 'rose', sellableStock: 1 };
    const withRose = [...four.slice(0, 3), stem('r', 'rose', four[3]!.slot)];
    // The only rose is already in the bouquet: no second one, neither added nor as a replacement.
    expect(planCardDrop(withRose, lastRose, { kind: 'bouquet' })).toEqual({
      kind: 'blocked',
      reason: 'not_enough_stock',
    });
    expect(planCardDrop(withRose, lastRose, { kind: 'stem', stemId: 's0' })).toEqual({
      kind: 'blocked',
      reason: 'not_enough_stock',
    });
    // Not in the bouquet yet: one may go in.
    expect(planCardDrop(four, lastRose, { kind: 'stem', stemId: 's0' })).toMatchObject({
      kind: 'replace',
    });
  });

  it('sold-out flowers cannot be dropped anywhere', () => {
    const soldOut = { id: 'rose', sellableStock: 0 };
    for (const target of [
      { kind: 'bouquet' } as const,
      { kind: 'stem', stemId: 's0' } as const,
      { kind: 'slot', slot: emptySlotsOfFour[0]! } as const,
    ]) {
      expect(planCardDrop(four, soldOut, target)).toEqual({ kind: 'blocked', reason: 'sold_out' });
    }
  });
});
