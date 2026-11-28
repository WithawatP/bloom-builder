'use client';

// Back office building blocks (DESIGN.md §9 Admin): the same tokens as the shop, flatter — panels
// use shadow-sm with no lift and no md/lg shadows, tables sit on `cloud` with `line` row rules and
// 48px rows, numbers are tabular.
import type { AdminPerson } from '@bloom-builder/shared';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TdHTMLAttributes,
  type ThHTMLAttributes,
  useEffect,
  useId,
  useState,
} from 'react';
import { Select } from '@/components/ui/Dropdown';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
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

/** Search box that reports what was typed after a short pause. */
export function SearchBox({
  value,
  onSearch,
  placeholder,
  label,
  className,
}: {
  value: string;
  onSearch: (text: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  // The URL changed from elsewhere (back button, a dashboard link): show it.
  if (value !== synced) {
    setSynced(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const id = setTimeout(() => onSearch(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text, value, onSearch]);
  return (
    <label className={cn('relative block', className)}>
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        strokeWidth={1.8}
        className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className="h-12 w-full rounded-field border border-line bg-cloud pr-4 pl-11 text-base text-ink placeholder:text-muted/80 focus-visible:border-olive"
      />
    </label>
  );
}

/** A labelled select for a filter bar (the shared Select, 44px). */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      <Select id={id} size="sm" value={value} onChange={onChange} options={options} />
    </div>
  );
}

/** Colour dot of a flower, paper or ribbon (catalog data, not page design). */
export function Swatch({ color, className }: { color: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(74,50,38,0.15)]',
        className,
      )}
      style={{ backgroundColor: color ?? 'transparent' }}
    />
  );
}

/** On/off switch (role="switch"). */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex min-h-11 items-center gap-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      {/* Track: an olive layer fades over the line colour; the knob slides with the spring. */}
      <span aria-hidden className="relative inline-block h-7 w-12 shrink-0 rounded-full bg-line">
        <span
          className={cn(
            'absolute inset-0 rounded-full bg-olive transition-opacity duration-(--motion-spring) ease-(--ease-out)',
            checked ? 'opacity-100' : 'opacity-0',
          )}
        />
        <span
          className={cn(
            'absolute top-1 left-1 size-5 rounded-full bg-cloud shadow-sm',
            'transition-[translate] duration-(--motion-spring) ease-(--ui-spring)',
            checked && 'translate-x-5',
          )}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}

/** Asks before something that cannot be undone. */
/** A person's name, or "deleted customer" once the account was deleted (its orders stay, M5.2). */
export function usePersonName(): (person: AdminPerson) => string {
  const t = useTranslations('Admin.common');
  return (person) => (person.deleted ? t('deletedCustomer') : person.name);
}

export function ConfirmModal({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  onConfirm,
  pending,
  danger = true,
  error,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: () => void;
  pending?: boolean;
  danger?: boolean;
  error?: string | null;
  children?: ReactNode;
}) {
  const t = useTranslations('Common');
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      dismissible={!pending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            {t('cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}

/** Baht input (forms take baht; the api stores satang). */
export function BahtInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted"
      >
        ฿
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        {...props}
        className={cn(
          'h-12 w-full rounded-field border border-line bg-cloud pr-4 pl-9 text-base text-ink tabular-nums focus-visible:border-olive aria-invalid:border-danger',
          props.className,
        )}
      />
    </div>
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
