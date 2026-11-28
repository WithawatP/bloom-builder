'use client';

import { ChevronLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HTMLAttributes, ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';

/** Page title, one line of explanation, actions on the right (stacked on phones). */
export function AdminPageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** `{ href, label }` of the parent list. */
  back?: { href: string; label: string };
}) {
  return (
    <header className="mb-5 flex flex-col gap-3 md:mb-6 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        {back && (
          <Link
            href={back.href}
            className="-ml-1 inline-flex min-h-11 w-fit items-center gap-1 rounded-full pr-3 text-sm text-muted hover:text-ink print:hidden"
          >
            <ChevronLeft aria-hidden strokeWidth={2} className="size-4" />
            {back.label}
          </Link>
        )}
        <h1 className="text-xl font-medium md:text-2xl">{title}</h1>
        {description && <div className="max-w-3xl text-sm text-muted">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
    </header>
  );
}

/** A flat cloud panel (no lift highlight, DESIGN.md §9). */
export function AdminPanel({
  title,
  action,
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & { title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn('rounded-card bg-cloud p-4 shadow-sm md:p-5', className)} {...rest}>
      {(title || action) && (
        <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
          {title && <h2 className="text-base font-medium">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A small "label: value" row of a details list. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="shrink-0 text-sm text-muted sm:w-36">{label}</dt>
      <dd className="min-w-0 text-sm text-ink">{children}</dd>
    </div>
  );
}

/** Error text for a failed query, with a retry button. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('Common');
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-card bg-cloud p-5 shadow-sm"
    >
      <p className="text-sm text-danger">{message}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t('retry')}
      </Button>
    </div>
  );
}
