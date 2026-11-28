'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';

/**
 * Table on a cloud panel. It is a size container (M5.1): cells drop less important columns by the
 * table's own width with `@max-3xl:hidden` & co. (the space left by the sidebar or rail, not the
 * window), so a portrait or landscape iPad shows the columns that fit; below `minWidth` it scrolls
 * sideways instead of squashing.
 */
export function DataTable({
  label,
  minWidth = 560,
  children,
  className,
}: {
  label: string;
  minWidth?: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      // `relative`: an absolutely placed child (a header's sr-only label) is clipped by this scroller
      // instead of widening the page on a phone (issue #9).
      className={cn(
        'relative @container overflow-x-auto rounded-card bg-cloud shadow-sm',
        className,
      )}
    >
      <table className="w-full border-collapse text-sm" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

export function Th({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'h-11 px-3 text-left align-middle text-xs font-normal whitespace-nowrap text-muted first:pl-5 last:pr-5',
        className,
      )}
      {...rest}
    />
  );
}

export function Td({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn('h-12 border-t border-line px-3 align-middle first:pl-5 last:pr-5', className)}
      {...rest}
    />
  );
}

/** Rows while a table loads. */
export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2 rounded-card bg-cloud p-4 shadow-sm" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

/** "Page 2 of 5 · 87 orders" with previous / next. */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const t = useTranslations('Admin.common');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  return (
    <nav
      aria-label={t('pagination')}
      className="mt-4 flex items-center justify-between gap-3 text-sm text-muted"
    >
      <span className="tabular-nums">{t('pageOf', { page, pages, total })}</span>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          icon={<ChevronLeft aria-hidden strokeWidth={2} className="size-4" />}
        >
          {t('previous')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className="flex-row-reverse"
          icon={<ChevronRight aria-hidden strokeWidth={2} className="size-4" />}
        >
          {t('next')}
        </Button>
      </div>
    </nav>
  );
}
