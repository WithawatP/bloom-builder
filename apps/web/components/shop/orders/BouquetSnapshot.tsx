'use client';

import { useCallback, useState } from 'react';
import { cn } from '@/lib/cn';

/** A bouquet in line art (wrap cone, three heads, ribbon): the placeholder for a missing picture. */
function BouquetIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="17" cy="14" r="5" />
      <circle cx="31" cy="14" r="5" />
      <circle cx="24" cy="9" r="5" />
      <path d="M10 19 L24 44 L38 19 C33 22 28 21 24 18 C20 21 15 22 10 19 Z" />
      <path d="M19 33 C21 31 27 31 29 33 M24 32 L21 37 M24 32 L27 37" />
    </svg>
  );
}

/**
 * An order's bouquet snapshot (list card and order page). When there is none, or it does not load
 * (an unreachable host, a removed file), a designed placeholder — a faint bouquet on the card
 * colour — shows instead of the browser's broken-image icon (M4.4).
 */
export function BouquetSnapshot({
  src,
  alt,
  size,
  className,
  iconClassName,
  loading,
}: {
  src: string | null;
  alt: string;
  /** Intrinsic width/height hint (the box itself is sized by `className`). */
  size: number;
  className: string;
  iconClassName: string;
  loading?: 'lazy' | 'eager';
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // An image that already failed before React attached onError (e.g. cached failure).
  const checkLoaded = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth === 0 && src) setFailedSrc(src);
    },
    [src],
  );

  if (!src || failedSrc === src) {
    return (
      <span
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        data-snapshot-placeholder
        className={cn('grid place-items-center bg-cloud-2 text-muted/45', className)}
      >
        <BouquetIcon className={iconClassName} />
      </span>
    );
  }
  return (
    // Snapshot from the api / Vercel Blob; a plain img keeps any host working.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={checkLoaded}
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading={loading}
      onError={() => setFailedSrc(src)}
      className={cn('bg-cloud-2 object-cover', className)}
    />
  );
}
