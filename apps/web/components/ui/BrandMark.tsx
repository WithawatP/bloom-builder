import { cn } from '@/lib/cn';

/**
 * The manydokk logo mark: three faceted tulips (public/brand/logo-mark.svg, drawn by
 * scripts/brand-logos.mjs). Decorative — the shop name always stands next to it or labels its link.
 * `mono`: ink only, for print (the arrangement sheet).
 */
export function BrandMark({ className, mono = false }: { className?: string; mono?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a 2–3 KB static SVG; next/image adds nothing here
    <img
      src={mono ? '/brand/logo-mark-mono.svg' : '/brand/logo-mark.svg'}
      alt=""
      aria-hidden
      width={233}
      height={231}
      draggable={false}
      className={cn('size-10 shrink-0 select-none', className)}
    />
  );
}
