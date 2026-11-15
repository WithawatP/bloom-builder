import { LowPolyFlower } from '@/components/ui/LowPolyFlower';
import { cn } from '@/lib/cn';

/**
 * Low-poly SVG thumbnails exported from the Figma builder frames (public/thumbnails), by modelKey.
 * DESIGN.md §7: SVG stand-ins until thumbnails are rendered from the real 3D models.
 */
const BUNDLED_THUMBNAILS = new Set([
  'rose_pink',
  'peony',
  'tulip',
  'daisy',
  'lily',
  'hydrangea',
  'rose_red',
  'tulip_white',
]);

export function thumbnailSrc(flower: {
  thumbnailUrl: string | null;
  modelKey: string;
}): string | null {
  if (flower.thumbnailUrl) return flower.thumbnailUrl;
  return BUNDLED_THUMBNAILS.has(flower.modelKey)
    ? `/thumbnails/flower_${flower.modelKey}.svg`
    : null;
}

/** Flower picture for a tile: the catalog thumbnail, a bundled SVG, or a generated one. */
export function FlowerThumb({
  flower,
  className,
}: {
  flower: { thumbnailUrl: string | null; modelKey: string; colorHex: string };
  className?: string;
}) {
  const src = thumbnailSrc(flower);
  if (!src) return <LowPolyFlower color={flower.colorHex} className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static/remote SVGs; next/image adds nothing here
    <img src={src} alt="" aria-hidden draggable={false} className={cn('select-none', className)} />
  );
}
