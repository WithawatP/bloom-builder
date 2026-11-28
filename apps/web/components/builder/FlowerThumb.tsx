import { LowPolyFlower } from '@/components/ui/LowPolyFlower';
import { FLOWER_MODEL_VERSIONS } from '@/components/builder/scene/models/available-models';
import { modelFileKey } from '@/components/builder/scene/models/registry';
import { cn } from '@/lib/cn';

/**
 * Card thumbnails rendered from the Blender models (M6.5, DESIGN.md §7: one angle for every flower,
 * transparent, 256 × 256) by assets/blender/scripts/render_flowers.py, one per catalog modelKey:
 * /thumbnails/flower_<modelKey>.v<model version>.webp — the version follows the model's, so a
 * changed model brings a new picture URL with it.
 */
export const BUNDLED_THUMBNAILS: ReadonlySet<string> = new Set([
  'tulip',
  'tulip_white',
  'rose_pink',
  'rose_red',
  'rose_white',
  'peony',
  'daisy',
  'hydrangea',
  'lily',
  'sunflower',
  'carnation',
  'gypsophila',
]);

export function thumbnailSrc(flower: {
  thumbnailUrl: string | null;
  modelKey: string;
}): string | null {
  if (flower.thumbnailUrl) return flower.thumbnailUrl;
  if (!BUNDLED_THUMBNAILS.has(flower.modelKey)) return null;
  const version = FLOWER_MODEL_VERSIONS[modelFileKey(flower.modelKey)] ?? 1;
  return `/thumbnails/flower_${flower.modelKey}.v${version}.webp`;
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
    // eslint-disable-next-line @next/next/no-img-element -- tiny static/remote images (≤ 10 KB); next/image adds nothing here
    <img src={src} alt="" aria-hidden draggable={false} className={cn('select-none', className)} />
  );
}
