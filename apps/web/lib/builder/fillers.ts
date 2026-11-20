// Filler greenery of a bouquet (docs/SPEC.md §6, M6.4): which sprig goes where. Pure and
// deterministic, so the same bouquet always gets the same greenery and re-renders never flicker.
//
// Free decoration, not a product: no price, no stock, not in the catalogue, not saved in a preset
// or an order — it is derived from the stems on every render and never touches state.
// Every bouquet gets the sprigs round its heads (FILLER_ANCHORS of its size); each empty slot of
// a large bouquet gets 2–3 more instead of the head (EMPTY_SLOT_FILLERS). The kinds are mixed
// (each kind used about as often), with a little spin and size variation, all seeded from a hash
// of the bouquet's stems and the anchor.
import {
  EMPTY_SLOT_FILLERS,
  FILLER_ANCHORS,
  type FillerAnchor,
  type FillerPose,
  fillerPose,
} from './bouquet-layout';
import { arrangeBouquet, type BouquetSize, type SlotIndex } from './slots';
import type { BouquetStem } from './types';

export const FILLER_KINDS = ['eucalyptus', 'fern', 'dustymiller'] as const;
export type FillerKind = (typeof FILLER_KINDS)[number];

/** Sprigs come 85–100% of FILLER_LENGTH long (tips fixed, so they never reach further). */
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

/** The bouquet as the greenery sees it: which flower is in which slot (stem ids left out). */
export function bouquetSignature(stems: readonly Pick<BouquetStem, 'flowerId' | 'slot'>[]): string {
  return [...stems]
    .sort((a, b) => a.slot - b.slot)
    .map((s) => `${s.slot}:${s.flowerId}`)
    .join('|');
}

/** A number in [0, 1) from a hash, picking out different bits for different uses. */
function unit(hash: number, salt: number): number {
  return hashString(`${hash}:${salt}`) / 0x100000000;
}

export function fillerPlacements(stems: readonly BouquetStem[]): FillerPlacement[] {
  if (stems.length === 0) return [];
  const { size, emptySlots } = arrangeBouquet(stems);
  const signature = bouquetSignature(stems);
  const anchors: { anchor: FillerAnchor; slot: SlotIndex | null }[] = [
    ...FILLER_ANCHORS[size].map((anchor) => ({ anchor, slot: null })),
    ...emptySlots.flatMap((slot) => EMPTY_SLOT_FILLERS[slot].map((anchor) => ({ anchor, slot }))),
  ];
  // Kinds in turn over the anchors in a seeded order: mixed, every kind about as often.
  const seeded = anchors.map((a) => ({ ...a, hash: hashString(`${signature}#${a.anchor.id}`) }));
  const order = [...seeded].sort(
    (a, b) => a.hash - b.hash || a.anchor.id.localeCompare(b.anchor.id),
  );
  const first = hashString(signature) % FILLER_KINDS.length;
  const kindOf = new Map(
    order.map((a, i) => [a.anchor.id, FILLER_KINDS[(first + i) % FILLER_KINDS.length]!] as const),
  );
  return seeded.map(({ anchor, slot, hash }) => {
    const kind = kindOf.get(anchor.id)!;
    const scale = SCALE_RANGE[0] + (SCALE_RANGE[1] - SCALE_RANGE[0]) * unit(hash, 1);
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
