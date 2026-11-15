import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Single column, max 720px, on the page background (DESIGN.md §9 checkout / account / orders).
 * The h1 is 20px on phones, 24px from tablet up (DESIGN.md §3).
 */
export function PageShell({
  title,
  actions,
  children,
  className,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mx-auto w-full max-w-[720px] px-4 pt-4 pb-16 md:px-6 md:pt-8', className)}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 md:mb-6">
        <h1 className="text-xl font-medium text-ink md:text-2xl">{title}</h1>
        {actions}
      </div>
      {children}
    </div>
  );
}
