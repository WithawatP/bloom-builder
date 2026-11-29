'use client';

import { type Locale, type StockShortage } from '@bloom-builder/shared';
import { ChevronRight, CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { Select, type SelectOption } from '@/components/ui/Dropdown';
import { Panel } from '@/components/ui/Panel';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';
import { ErrorText } from '@/components/ui/ErrorText';

export type FieldName = 'addressId' | 'deliveryDate' | 'deliverySlot' | 'cardMessage';

/** One line of "what is missing": its text and where tapping it goes. */
export interface MissingItem {
  key: 'zone' | 'addressId' | 'deliverySlot';
  /** The field it belongs to (its error shows there too); none for the closed-zone line. */
  field?: FieldName;
  text: string;
  go: () => void;
  /** A button label instead of the chevron ("Change address"). */
  action?: string;
}

export const PAGE_PROBLEMS_ID = 'checkout-problems';

/** Phones: scrolls to the stock / server error shown in full above the bouquet. */
export function showPageProblems() {
  const target = document.getElementById(PAGE_PROBLEMS_ID);
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  target.focus({ preventScroll: true });
}

/** Scrolls to and focuses the visible control of a field (desktop and phone render different ones). */
export function focusField(field: FieldName) {
  const target = [...document.querySelectorAll<HTMLElement>(`[data-field="${field}"]`)].find(
    (el) => el.getClientRects().length > 0,
  );
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  target.focus({ preventScroll: true });
}

export function Section({
  title,
  action,
  className,
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Panel aria-labelledby={id} className={cn('flex flex-col gap-3 p-5 md:p-6', className)}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-medium text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </Panel>
  );
}

export function LabelledSelect({
  label,
  field,
  value,
  error,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  field: FieldName;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <Select
        id={id}
        value={value}
        data-field={field}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        className={cn('tabular-nums', error && 'ring-2 ring-danger/40')}
      />
      {error && <FieldError id={errorId} message={error} />}
    </div>
  );
}

export function FieldError({ message, id }: { message: string; id?: string }) {
  return (
    <ErrorText id={id}>
      <span>{message}</span>
    </ErrorText>
  );
}

export function ErrorLine({ message }: { message: string }) {
  return (
    <ErrorText role="alert" size="form">
      <span>{message}</span>
    </ErrorText>
  );
}

/** What is still missing, each a button that takes you to it (its field, or the address picker). */
export function MissingList({ items }: { items: readonly MissingItem[] }) {
  const t = useTranslations('Checkout.missing');
  if (items.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col gap-1">
      <p className="text-sm font-medium text-danger">{t('title')}</p>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              onClick={item.go}
              className="-mx-2 flex min-h-9 w-[calc(100%+16px)] items-center gap-1.5 rounded-field px-2 text-left text-sm text-danger underline-offset-4 hover:underline"
            >
              <CircleAlert aria-hidden strokeWidth={2} className="size-4 shrink-0" />
              <span className="flex-1">{item.text}</span>
              {item.action ? (
                <span className="shrink-0 text-ink underline">{item.action}</span>
              ) : (
                <ChevronRight aria-hidden strokeWidth={2} className="size-4 shrink-0" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ShortageAlert({ shortage }: { shortage: StockShortage[] }) {
  const t = useTranslations('Checkout.shortage');
  const locale = useLocale() as Locale;
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-field bg-cloud-2 p-4">
      <ErrorText size="form" className="font-medium">
        {t('title')}
      </ErrorText>
      <ul className="flex flex-col gap-1 text-sm text-ink">
        {shortage.map((s) => (
          <li key={s.flowerId}>
            {s.available === 0
              ? t('soldOut', { name: s.name[locale], needed: s.needed })
              : t('short', { name: s.name[locale], needed: s.needed, available: s.available })}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{t('hint')}</p>
      <Link
        href={routes.builder}
        className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'self-start' })}
      >
        {t('back')}
      </Link>
    </div>
  );
}
