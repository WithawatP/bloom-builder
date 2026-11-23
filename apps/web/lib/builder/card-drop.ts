// Dropping a flower card on the bouquet (M4.3, desktop: drag a card from the picker onto the
// scene; a click still adds as before). Pure rules, shared by the scene highlight and the drop:
// - on an empty slot → the stem goes in that slot;
// - on a stem → it replaces that stem (same slot, one undo step);
// - anywhere else on the bouquet → the next free slot of FILL_ORDER;
// - outside the bouquet → nothing (cancelled).
// The same limits as a click apply (CLAUDE.md rule 4): at most MAX_STEMS_PER_BOUQUET stems, never
// more stems of a flower than its sellable stock, sold-out flowers cannot be dragged at all.
import { type AddStemBlock, canAddStem, countStems } from './rules';
import { nextFreeSlot, type SlotIndex } from './slots';
import type { BouquetStem, StockedFlower } from './types';

/** Where a dragged card is (or was let go) over the scene; null = not over the bouquet. */
export type CardDropTarget =
  { kind: 'stem'; stemId: string } | { kind: 'slot'; slot: SlotIndex } | { kind: 'bouquet' };

export type CardDropPlan =
  /** A new stem in `slot`. */
  | { kind: 'add'; slot: SlotIndex }
  /** `stemId` gives its slot to a stem of the dragged flower. */
  | { kind: 'replace'; stemId: string; slot: SlotIndex }
  /** Nothing happens: let go outside the bouquet, or on a stem of the same flower. */
  | { kind: 'cancel' }
  /** Not allowed — the same reasons (and messages) as a click on the card. */
  | { kind: 'blocked'; reason: AddStemBlock };

export function planCardDrop(
  stems: readonly BouquetStem[],
  flower: StockedFlower,
  target: CardDropTarget | null,
): CardDropPlan {
  if (target === null) return { kind: 'cancel' };
  if (flower.sellableStock <= 0) return { kind: 'blocked', reason: 'sold_out' };

  // A slot that was filled meanwhile counts as its stem.
  const occupant =
    target.kind === 'stem'
      ? stems.find((s) => s.id === target.stemId)
      : target.kind === 'slot'
        ? stems.find((s) => s.slot === target.slot)
        : undefined;

  if (occupant) {
    if (occupant.flowerId === flower.id) return { kind: 'cancel' };
    // The stem leaves, so it does not count against the bouquet size; stock must cover one more.
    if (countStems(stems, flower.id) >= flower.sellableStock) {
      return { kind: 'blocked', reason: 'not_enough_stock' };
    }
    return { kind: 'replace', stemId: occupant.id, slot: occupant.slot };
  }

  const check = canAddStem(stems, flower);
  if (!check.ok) return { kind: 'blocked', reason: check.reason };
  const slot = target.kind === 'slot' ? target.slot : nextFreeSlot(stems);
  if (slot === null) return { kind: 'blocked', reason: 'bouquet_full' };
  return { kind: 'add', slot };
}
