import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Single column, max 720px, on the page background (DESIGN.md §9 checkout / account / orders).
 * `wide` (checkout) leaves room for the price summary beside the form from `lg`.
 * The h1 is 20px on phones, 24px from tablet up (DESIGN.md §3).
 */
export function PageShell({
  title,
  actions,
  children,
  wide = false,
  compact = false,
  className,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  /** Less space above and below (checkout: everything fits one desktop screen). */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'mx-auto w-full px-4 pt-4 pb-16 md:px-6',
        compact ? 'md:pt-6 lg:pb-6' : 'md:pt-8',
        wide ? 'max-w-[720px] lg:max-w-[1080px]' : 'max-w-[720px]',
        className,
      )}
    >
      <div
        className={cn(
          'mb-5 flex flex-wrap items-center justify-between gap-3',
          compact ? 'md:mb-4' : 'md:mb-6',
        )}
      >
        <h1 className="text-xl font-medium text-ink md:text-2xl">{title}</h1>
        {actions}
      </div>
      {children}
    </div>
  );
}
