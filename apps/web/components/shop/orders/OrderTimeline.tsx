'use client';

import type { Locale, Order, OrderStatus } from '@bloom-builder/shared';
import { Check, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format-date';

/** The way an order normally goes. */
const PATH: readonly OrderStatus[] = [
  'pending_payment',
  'paid',
  'preparing',
  'out_for_delivery',
  'delivered',
];

type StepState = 'done' | 'current' | 'upcoming' | 'stopped';

interface Step {
  status: OrderStatus;
  state: StepState;
  at: string | null;
}

/**
 * Steps to draw: the normal path with what has happened ticked off; an order that expired or was
 * cancelled shows what actually happened, ending in that status.
 */
export function timelineSteps(order: Pick<Order, 'status' | 'statusHistory'>): Step[] {
  const at = new Map<OrderStatus, string>();
  for (const entry of order.statusHistory) at.set(entry.status, entry.at);
  if (order.status === 'expired' || order.status === 'cancelled') {
    return order.statusHistory.map((entry, i, all) => ({
      status: entry.status,
      state: i === all.length - 1 ? 'stopped' : 'done',
      at: entry.at,
    }));
  }
  const current = PATH.indexOf(order.status);
  return PATH.map((status, i) => ({
    status,
    state: i < current ? 'done' : i === current ? 'current' : 'upcoming',
    at: at.get(status) ?? null,
  }));
}

/**
 * Order status as a stepper (M4.1): across the page from `lg`, a compact vertical list on phones.
 * `hideHeading` keeps the "Status" heading for screen readers only (the desktop stepper at the top
 * of the order card, M4.2).
 */
export function OrderTimeline({
  order,
  hideHeading = false,
  className,
}: {
  order: Order;
  hideHeading?: boolean;
  className?: string;
}) {
  const t = useTranslations('OrderPage');
  const tStatus = useTranslations('OrderStatus');
  const locale = useLocale() as Locale;
  const headingId = useId();
  const steps = timelineSteps(order);

  return (
    <section aria-labelledby={headingId} className={cn('flex flex-col gap-3', className)}>
      <h2 id={headingId} className={cn('text-sm font-medium text-muted', hideHeading && 'sr-only')}>
        {t('timeline')}
      </h2>
      <ol className="flex flex-col lg:flex-row">
        {steps.map((step, i) => {
          const last = i === steps.length - 1;
          return (
            <li
              key={`${step.status}-${i}`}
              aria-current={step.state === 'current' ? 'step' : undefined}
              className="relative flex min-w-0 gap-3 pb-3 last:pb-0 lg:flex-1 lg:flex-col lg:gap-2 lg:pb-0"
            >
              {/* Connector to the next step: down on phones, across on desktop. */}
              {!last && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-6 bottom-0 left-[11px] w-0.5 lg:top-[11px] lg:right-0 lg:bottom-auto lg:left-6 lg:h-0.5 lg:w-auto',
                    step.state === 'done' ? 'bg-olive' : 'bg-line',
                  )}
                />
              )}
              <StepDot state={step.state} />
              <span className="flex min-w-0 flex-col lg:pr-3">
                <span
                  className={cn(
                    'text-sm',
                    step.state === 'upcoming' ? 'text-muted' : 'text-ink',
                    step.state === 'current' && 'font-medium',
                    step.state === 'stopped' && 'font-medium text-danger',
                  )}
                >
                  {tStatus(step.status)}
                </span>
                {step.at && (
                  <span className="text-xs text-muted tabular-nums">
                    {formatDateTime(step.at, locale)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function StepDot({ state }: { state: StepState }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative z-10 grid size-6 shrink-0 place-items-center rounded-full',
        state === 'done' && 'bg-olive text-cloud',
        state === 'current' && 'bg-cloud shadow-[inset_0_0_0_2px_var(--color-olive)]',
        state === 'upcoming' && 'bg-cloud-2 shadow-[inset_0_0_0_2px_var(--color-line)]',
        state === 'stopped' && 'bg-danger text-cloud',
      )}
    >
      {state === 'done' && <Check strokeWidth={2.5} className="size-3.5" />}
      {state === 'current' && <span className="size-2.5 rounded-full bg-olive" />}
      {state === 'stopped' && <X strokeWidth={2.5} className="size-3.5" />}
    </span>
  );
}
