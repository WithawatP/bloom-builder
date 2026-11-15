import { sceneColors, seedPalette } from '@bloom-builder/shared';
import { FlowerHead, shade } from '@/components/ui/LowPolyFlower';

const { flowers, papers, ribbons } = seedPalette;

/**
 * Still image of a bouquet on the cloud pedestal for the landing page (DESIGN.md §9 allows a
 * still). Flat-shaded polygons in scene colours, so it reads like the 3D builder.
 */
export function BouquetIllustration({ className }: { className?: string }) {
  const paper = papers.blush;
  const ribbon = ribbons.olive;
  const top = sceneColors.pedestalTop;
  const bottom = sceneColors.pedestalBottom;

  return (
    <svg viewBox="0 0 360 360" aria-hidden className={className}>
      {/* Cloud pedestal: puffs with a darker underside. */}
      <ellipse cx="180" cy="330" rx="136" ry="14" fill={bottom} opacity="0.7" />
      <ellipse cx="118" cy="312" rx="62" ry="26" fill={bottom} />
      <ellipse cx="180" cy="306" rx="84" ry="32" fill={bottom} />
      <ellipse cx="246" cy="312" rx="62" ry="26" fill={bottom} />
      <ellipse cx="118" cy="304" rx="60" ry="24" fill={top} />
      <ellipse cx="180" cy="296" rx="82" ry="30" fill={top} />
      <ellipse cx="246" cy="304" rx="60" ry="24" fill={top} />

      {/* Back flap of the wrapping paper. */}
      <polygon points="98,156 180,118 262,156" fill={shade(paper, 0.8)} />

      {/* Leaves. */}
      <polygon points="118,156 84,108 138,140" fill={sceneColors.foliage} />
      <polygon points="118,156 138,140 108,128" fill={sceneColors.foliageShadow} />
      <polygon points="242,156 280,104 222,140" fill={sceneColors.foliageLight} />
      <polygon points="242,156 222,140 254,126" fill={sceneColors.foliage} />
      <polygon points="180,132 196,64 170,112" fill={sceneColors.foliageShadow} />

      {/* Flowers, back to front. */}
      <FlowerHead cx={130} cy={124} r={32} color={flowers.tulip} rotate={10} />
      <FlowerHead cx={232} cy={122} r={31} color={flowers.peony} rotate={-8} />
      <FlowerHead cx={182} cy={98} r={37} color={flowers.roseRed} rotate={4} />
      <FlowerHead
        cx={150}
        cy={150}
        r={28}
        color={flowers.daisy}
        center={flowers.daisyCenter}
        petals={8}
      />
      <FlowerHead cx={212} cy={152} r={27} color={flowers.hydrangea} petals={5} rotate={18} />
      <FlowerHead cx={180} cy={136} r={22} color={flowers.rosePink} rotate={30} />

      {/* Paper cone front, two facets. */}
      <polygon points="92,160 180,176 180,292" fill={paper} />
      <polygon points="180,176 268,160 180,292" fill={shade(paper, 0.88)} />

      {/* Ribbon bow. */}
      <polygon points="180,236 144,218 150,252" fill={ribbon} />
      <polygon points="180,236 216,218 210,252" fill={shade(ribbon, 0.85)} />
      <polygon points="176,240 162,280 174,274" fill={shade(ribbon, 0.85)} />
      <polygon points="184,240 198,280 186,274" fill={ribbon} />
      <polygon points="180,228 188,236 180,244 172,236" fill={shade(ribbon, 0.75)} />
    </svg>
  );
}
