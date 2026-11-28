'use client';

import {
  type CatalogFlower,
  type Preset,
  type SlotIndex,
  sceneColors,
} from '@bloom-builder/shared';
import { FlowerHead } from '@/components/ui/LowPolyFlower';
import { cn } from '@/lib/cn';

/** Where each slot's head sits in the card's small 2-3-1 picture (viewBox 0 0 64 56). */
const PREVIEW_AT: Record<SlotIndex, [number, number]> = {
  0: [22, 14],
  1: [42, 14],
  2: [13, 29],
  3: [32, 28],
  4: [51, 29],
  5: [32, 43],
};

export function PresetPreview({
  preset,
  flowers,
  compact,
}: {
  preset: Preset;
  flowers: ReadonlyMap<string, CatalogFlower>;
  compact: boolean;
}) {
  const soldOut = new Set(preset.availability.soldOutFlowers.map((f) => f.flowerId));
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 56"
      className={cn(
        'shrink-0 rounded-field bg-cloud-2',
        // As tall as the three lines beside it (24 + 28 + 16 px + gaps).
        compact ? 'size-[76px]' : 'size-[76px] md:size-20',
      )}
    >
      {[...preset.stems]
        .sort((a, b) => a.slot - b.slot)
        .map((stem) => {
          const [cx, cy] = PREVIEW_AT[stem.slot];
          const color = soldOut.has(stem.flowerId)
            ? sceneColors.soldOut
            : (flowers.get(stem.flowerId)?.colorHex ?? sceneColors.soldOut);
          return <FlowerHead key={stem.slot} cx={cx} cy={cy} r={9} color={color} />;
        })}
    </svg>
  );
}
