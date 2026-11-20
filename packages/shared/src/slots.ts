// Fixed bouquet slots (docs/SPEC.md §6 "ช่องวางดอก"), shared by the web builder and the api
// (presets, orders). Every stem stores a slot of the LARGE bouquet — six slots in a 2-3-1
// upside-down triangle, numbered in reading order:
//
//          0   1          back row: highest
//        2   3   4        middle row
//            5            front: lowest
//
// New stems take the first free slot of FILL_ORDER.
import { MAX_STEMS_PER_BOUQUET } from './constants';

export type SlotIndex = 0 | 1 | 2 | 3 | 4 | 5;

/** One slot per allowed stem. */
export const SLOT_COUNT = MAX_STEMS_PER_BOUQUET;
export const SLOTS: readonly SlotIndex[] = [0, 1, 2, 3, 4, 5];

/** middle-centre → top-left → top-right → front → middle-left → middle-right */
export const FILL_ORDER: readonly SlotIndex[] = [3, 0, 1, 5, 2, 4];

export function isSlotIndex(value: number): value is SlotIndex {
  return Number.isInteger(value) && value >= 0 && value < SLOT_COUNT;
}
