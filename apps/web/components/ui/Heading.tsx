import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** A page's h1 (DESIGN.md §5: 20px on phones, 24px from md). */
export function PageTitle({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return <h1 className={cn('text-xl font-medium text-ink md:text-2xl', className)} {...rest} />;
}

/** A card's or a dialog's h2 (DESIGN.md §5 h2: 18px on phones, 20px from md). */
export function SectionTitle({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('text-h2-sm font-medium md:text-xl', className)} {...rest} />;
}
