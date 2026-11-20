// Fixed bouquet slots (docs/SPEC.md §6 "ช่องวางดอก").
//
// Every stem stores a slot of the LARGE bouquet — six slots in a 2-3-1 upside-down triangle
// (M6.4), numbered in reading order:
//
//          0   1          top row: highest, at the back
//        2   3   4        middle row (3 level with it, or a little behind)
//            5            front: lowest
//
// New stems take the first free slot of FILL_ORDER. Up to SMALL_BOUQUET_MAX stems make a small
// bouquet, which is only a different rendering: its stems are laid out in the reading order of
// their slots (1 = centre, 2 = the top pair, 3 = top pair + bottom). Growing or shrinking never
// rewrites the slots, so the order the customer arranged survives both ways.
import type { BouquetStem } from './types';

export type SlotIndex = 0 | 1 | 2 | 3 | 4 | 5;

/** Drawn for exactly MAX_STEMS_PER_BOUQUET stems (slots.test.ts checks they match). */
export const SLOT_COUNT = 6;
export const SLOTS: readonly SlotIndex[] = [0, 1, 2, 3, 4, 5];

/** middle-centre → top-left → top-right → front → middle-left → middle-right */
export const FILL_ORDER: readonly SlotIndex[] = [3, 0, 1, 5, 2, 4];

export const SMALL_BOUQUET_MAX = 3;

export type BouquetSize = 'small' | 'large';

export type SmallPosition = 'center' | 'topLeft' | 'topRight' | 'bottom';

/** Small-bouquet positions for 1, 2 and 3 stems, in reading order. */
export const SMALL_LAYOUTS: Readonly<Record<1 | 2 | 3, readonly SmallPosition[]>> = {
  1: ['center'],
  2: ['topLeft', 'topRight'],
  3: ['topLeft', 'topRight', 'bottom'],
};

/** Where something sits in the current layout. */
export type Spot = { size: 'large'; slot: SlotIndex } | { size: 'small'; position: SmallPosition };

export function spotKey(spot: Spot): string {
  return spot.size === 'large' ? `large-${spot.slot}` : `small-${spot.position}`;
}

export function isSlotIndex(value: number): value is SlotIndex {
  return Number.isInteger(value) && value >= 0 && value < SLOT_COUNT;
}

export function bouquetSize(stemCount: number): BouquetSize {
  return stemCount <= SMALL_BOUQUET_MAX ? 'small' : 'large';
}

/** The slot a new stem goes to, or null when the bouquet is full. */
export function nextFreeSlot(stems: readonly Pick<BouquetStem, 'slot'>[]): SlotIndex | null {
  const used = new Set(stems.map((s) => s.slot));
  return FILL_ORDER.find((slot) => !used.has(slot)) ?? null;
}

export interface StemPlacement {
  stemId: string;
  slot: SlotIndex;
  spot: Spot;
}

export interface BouquetArrangement {
  size: BouquetSize;
  /** One per stem, in reading order. */
  placements: StemPlacement[];
  /** Free slots of a large bouquet (filled with decorative leaves); always empty when small. */
  emptySlots: SlotIndex[];
}

/** Lays the stems out in the slots of the current bouquet size. */
export function arrangeBouquet(stems: readonly BouquetStem[]): BouquetArrangement {
  const ordered = [...stems].sort((a, b) => a.slot - b.slot);
  const size = bouquetSize(stems.length);
  if (size === 'large') {
    const used = new Set(ordered.map((s) => s.slot));
    return {
      size,
      placements: ordered.map((s) => ({
        stemId: s.id,
        slot: s.slot,
        spot: { size: 'large', slot: s.slot },
      })),
      emptySlots: SLOTS.filter((slot) => !used.has(slot)),
    };
  }
  const layout = ordered.length === 0 ? [] : SMALL_LAYOUTS[ordered.length as 1 | 2 | 3];
  return {
    size,
    placements: ordered.map((s, i) => ({
      stemId: s.id,
      slot: s.slot,
      spot: { size: 'small', position: layout[i]! },
    })),
    emptySlots: [],
  };
}
