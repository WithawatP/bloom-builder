'use client';

import type { ComponentProps } from 'react';
import { Link } from '@/i18n/navigation';
import { celebrate } from '@/lib/motion/celebrate';

/**
 * A button-like link into the builder that starts a bouquet ("start arranging", "arrange another"):
 * it celebrates on the press (sound + petals that keep falling over the builder) instead of the
 * usual click pop. Links back to fix the current bouquet ("edit bouquet") stay plain links.
 */
export function StartArrangingLink({ onClick, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      data-sound="none"
      onClick={(event) => {
        onClick?.(event);
        celebrate('start');
      }}
    />
  );
}
