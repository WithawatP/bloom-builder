import { MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import {
  arrangeBouquet,
  bouquetSize,
  FILL_ORDER,
  nextFreeSlot,
  SLOT_COUNT,
  type SlotIndex,
  spotKey,
} from './slots';
import type { BouquetStem } from './types';

const stem = (id: string, slot: SlotIndex): BouquetStem => ({ id, flowerId: `f-${id}`, slot });

/** Fill the bouquet the way addStem does. */
function fill(count: number): BouquetStem[] {
  const stems: BouquetStem[] = [];
  for (let i = 0; i < count; i++) stems.push(stem(`s${i + 1}`, nextFreeSlot(stems)!));
  return stems;
}

const spots = (stems: BouquetStem[]) =>
  Object.fromEntries(arrangeBouquet(stems).placements.map((p) => [p.stemId, spotKey(p.spot)]));

describe('bouquet slots', () => {
  it(`has one slot per allowed stem (MAX_STEMS_PER_BOUQUET = ${MAX_STEMS_PER_BOUQUET})`, () => {
    expect(SLOT_COUNT).toBe(MAX_STEMS_PER_BOUQUET);
    expect([...FILL_ORDER].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('fills middle-centre → top-left → top-right → front → middle-left → middle-right', () => {
    expect(fill(6).map((s) => s.slot)).toEqual([3, 0, 1, 5, 2, 4]);
    expect(nextFreeSlot(fill(6))).toBeNull();
  });

  it('refills the first free slot after a removal', () => {
    const stems = fill(5).filter((s) => s.slot !== 0);
    expect(nextFreeSlot(stems)).toBe(0);
  });

  it('is small up to 3 stems and large from 4', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(bouquetSize)).toEqual([
      'small',
      'small',
      'small',
      'small',
      'large',
      'large',
      'large',
    ]);
  });

  it('lays out small bouquets: 1 = centre, 2 = top pair, 3 = top pair + bottom', () => {
    expect(spots(fill(1))).toEqual({ s1: 'small-center' });
    // In reading order of their slots: s2 (top-left, 0), s3 (top-right, 1), s1 (middle, 3).
    expect(spots(fill(2))).toEqual({ s1: 'small-topRight', s2: 'small-topLeft' });
    expect(spots(fill(3))).toEqual({
      s1: 'small-bottom',
      s2: 'small-topLeft',
      s3: 'small-topRight',
    });
  });

  it('uses the real slots for a large bouquet and fills the gaps with leaves', () => {
    const arrangement = arrangeBouquet(fill(4));
    expect(arrangement.size).toBe('large');
    expect(spots(fill(4))).toEqual({
      s1: 'large-3',
      s2: 'large-0',
      s3: 'large-1',
      s4: 'large-5',
    });
    expect(arrangement.emptySlots).toEqual([2, 4]);
    expect(arrangeBouquet(fill(3)).emptySlots).toEqual([]);
    expect(arrangeBouquet(fill(6)).emptySlots).toEqual([]);
  });

  it('keeps the arranged order when growing 3 → 4 and shrinking back to 3', () => {
    const three = fill(3);
    const before = spots(three);
    const four = [...three, stem('s4', nextFreeSlot(three)!)];
    expect(arrangeBouquet(four).size).toBe('large');
    expect(spots(four.filter((s) => s.id !== 's4'))).toEqual(before);
  });

  it('keeps the left/right/bottom order when shrinking from a bouquet with gaps', () => {
    // Top-left, top-right and bottom are left after removing the others.
    const stems = [stem('tl', 0), stem('tr', 1), stem('b', 5)];
    expect(spots(stems)).toEqual({ tl: 'small-topLeft', tr: 'small-topRight', b: 'small-bottom' });
    // Adding a 4th fills the middle centre; the others go back to their large slots.
    const grown = [...stems, stem('new', nextFreeSlot(stems)!)];
    expect(spots(grown)).toEqual({ tl: 'large-0', tr: 'large-1', b: 'large-5', new: 'large-3' });
  });

  it('a swap in a small bouquet swaps the two positions', () => {
    const [a, b, c] = fill(3);
    const swapped = [{ ...a!, slot: b!.slot }, { ...b!, slot: a!.slot }, c!];
    expect(spots(swapped)).toEqual({
      s1: 'small-topLeft',
      s2: 'small-bottom',
      s3: 'small-topRight',
    });
  });
});
