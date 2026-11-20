// Filler greenery of a bouquet (docs/SPEC.md §6, M6.4): which sprig goes where. Pure and
// deterministic, so the same bouquet always gets the same greenery and re-renders never flicker.
//
// Free decoration, not a product: no price, no stock, not in the catalogue, not saved in a preset
// or an order — it is derived from the stems on every render and never touches state.
// Every bouquet gets the sprigs round its heads (FILLER_ANCHORS of its size); each empty slot of
// a large bouquet gets 2–3 more instead of the head (EMPTY_SLOT_FILLERS). Each sprig's kind,
// spin and size come from a hash of its anchor and the flowers in the spots next to it (its
// `near` list; "empty" for an empty one) — so adding or removing a stem changes only the sprigs
// next to that slot. Neighbouring anchors start the kind cycle at different points, so the kinds
// mix.
import {
  EMPTY_SLOT_FILLERS,
  FILLER_ANCHORS,
  type FillerAnchor,
  type FillerPose,
  fillerPose,
} from './bouquet-layout';
import { arrangeBouquet, type BouquetSize, type SlotIndex, spotKey } from './slots';
import type { BouquetStem } from './types';

export const FILLER_KINDS = ['eucalyptus', 'fern', 'dustymiller'] as const;
export type FillerKind = (typeof FILLER_KINDS)[number];

/** Sprigs come 85–100% of their anchor's length (tips fixed, so they never reach further). */
const SCALE_RANGE = [0.85, 1] as const;
/** Spin varies by up to ± this round the anchor's own (radians). */
const SPIN_JITTER = 0.5;

export interface FillerPlacement {
  /** Stable React key: the anchor and the kind. */
  key: string;
  kind: FillerKind;
  size: BouquetSize;
  /** The empty slot this sprig stands in for, or null for the sprigs round the heads. */
  slot: SlotIndex | null;
  pose: FillerPose;
}

/** FNV-1a, 32-bit: a small, stable string hash (no Math.random anywhere). */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A number in [0, 1) from a hash, picking out different bits for different uses. */
function unit(hash: number, salt: number): number {
  return hashString(`${hash}:${salt}`) / 0x100000000;
}

export function fillerPlacements(stems: readonly BouquetStem[]): FillerPlacement[] {
  if (stems.length === 0) return [];
  const { size, placements, emptySlots } = arrangeBouquet(stems);
  const flowerAt = new Map<string, string>();
  const byId = new Map(stems.map((s) => [s.id, s.flowerId]));
  for (const p of placements) flowerAt.set(spotKey(p.spot), byId.get(p.stemId) ?? 'empty');
  const anchors: { anchor: FillerAnchor; slot: SlotIndex | null; index: number }[] = [
    ...FILLER_ANCHORS[size].map((anchor, index) => ({ anchor, slot: null, index })),
    ...emptySlots.flatMap((slot) =>
      EMPTY_SLOT_FILLERS[slot].map((anchor, index) => ({ anchor, slot, index })),
    ),
  ];
  return anchors.map(({ anchor, slot, index }) => {
    const neighbours = anchor.near.map((key) => `${key}:${flowerAt.get(key) ?? 'empty'}`);
    const hash = hashString(`${anchor.id}#${neighbours.join('|')}`);
    const kind = FILLER_KINDS[(index + hash) % FILLER_KINDS.length]!;
    const scale =
      (anchor.scale ?? 1) * (SCALE_RANGE[0] + (SCALE_RANGE[1] - SCALE_RANGE[0]) * unit(hash, 1));
    const spin = anchor.spin + (unit(hash, 2) * 2 - 1) * SPIN_JITTER;
    return {
      key: `${anchor.id}:${kind}`,
      kind,
      size,
      slot,
      pose: fillerPose(size, { ...anchor, spin }, scale),
    };
  });
}
