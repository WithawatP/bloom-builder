import { seedPalette } from '@bloom-builder/shared';
import { FlowerHead } from '@/components/ui/LowPolyFlower';

/** Logo mark: a low-poly flower head in a floating cloud circle. */
export function BrandMark() {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-cloud float-sm">
      <svg viewBox="0 0 40 40" aria-hidden className="size-7">
        <FlowerHead
          cx={20}
          cy={20}
          r={17}
          color={seedPalette.flowers.rosePink}
          center={seedPalette.flowers.daisyCenter}
        />
      </svg>
    </span>
  );
}
