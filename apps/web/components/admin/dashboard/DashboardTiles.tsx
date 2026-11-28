'use client';

import { addDays, type Dashboard, DASHBOARD_SALES_DAYS } from '@bloom-builder/shared';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { ChipButton } from '@/components/ui/Chip';
import { useTabIndicator } from '@/components/ui/TabIndicator';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { formatBaht } from '@/lib/money';
import { motionMs } from '@/lib/motion/easing';
import { useAnimatedNumber } from '@/lib/motion/use-animated-number';
import { AdminPanel } from '../ui';
import { OrdersChart } from './OrdersChart';
import { SalesChart } from './SalesChart';

/** Chart ranges (M5.4): the last 7 or DASHBOARD_SALES_DAYS Bangkok days, today included. */
const RANGES = [7, DASHBOARD_SALES_DAYS] as const;

type Range = (typeof RANGES)[number];

/** A number counting up from 0 when the dashboard opens (M5.4 `count-up`; reduced motion: final). */
function useCountUp(value: number, step = 1): number {
  return useAnimatedNumber(value, { duration: motionMs('count-up'), from: 0, step });
}

/** A card whose header links to the filtered page it summarises. */
export function Card({
  title,
  href,
  linkLabel,
  children,
  className,
}: {
  title: string;
  href: string;
  linkLabel: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <AdminPanel
      className={className}
      title={title}
      action={
        <Link
          href={href}
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-xs text-muted hover:text-ink"
        >
          {linkLabel}
          <ChevronRight aria-hidden strokeWidth={2} className="size-4" />
        </Link>
      }
    >
      {children}
    </AdminPanel>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-sm text-muted">{children}</p>;
}

/** Row link inside a card list. */
export function RowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="-mx-2 flex min-h-11 items-center gap-3 rounded-field px-2 text-sm hover:bg-cloud-2"
      >
        {children}
      </Link>
    </li>
  );
}

/**
 * A sales figure. Phones (M5.1): today is the big card across the width, 7 and 30 days sit side
 * by side under it (`hero`); from `sm` the three are equal.
 */
export function SalesTile({
  label,
  figure,
  href,
  hero = false,
  className,
}: {
  label: string;
  figure: Dashboard['sales']['today'];
  href: string;
  hero?: boolean;
  className?: string;
}) {
  const t = useTranslations('Admin.dashboard');
  // Whole baht while counting (no satang flicker); the last frame is the exact figure.
  const satang = useCountUp(figure.totalSatang, 100);
  const orders = useCountUp(figure.orders);
  return (
    <Link
      href={href}
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-card bg-cloud p-4 shadow-sm pressable hover:-translate-y-px md:p-5',
        hero && 'max-sm:gap-1.5 max-sm:p-5',
        className,
      )}
    >
      <span className="text-sm text-muted">{label}</span>
      <span
        className={cn(
          'font-semibold text-price tabular-nums md:text-[26px]',
          hero ? 'text-[32px] leading-tight sm:text-2xl' : 'text-xl sm:text-2xl',
        )}
      >
        {formatBaht(satang)}
      </span>
      <span className="text-xs text-muted tabular-nums">{t('ordersCount', { count: orders })}</span>
    </Link>
  );
}

/** New confirmed customers: 7 days big, 30 days under it; counts up like the sales tiles. */
export function CustomersTile({
  figure,
  href,
  className,
}: {
  figure: Dashboard['newCustomers'];
  href: string;
  className?: string;
}) {
  const t = useTranslations('Admin.dashboard');
  const week = useCountUp(figure.last7Days);
  const month = useCountUp(figure.last30Days);
  return (
    <Link
      href={href}
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-card bg-cloud p-4 shadow-sm pressable hover:-translate-y-px md:p-5',
        className,
      )}
    >
      <span className="text-sm text-muted">{t('newCustomers7')}</span>
      <span className="text-xl font-semibold text-ink tabular-nums sm:text-2xl md:text-[26px]">
        {t('people', { count: week })}
      </span>
      <span className="text-xs text-muted tabular-nums">
        {t('newCustomers30', { days: DASHBOARD_SALES_DAYS, count: month })}
      </span>
    </Link>
  );
}

/** Sales and orders per day over the chosen range, one toggle above both charts. */
export function DailyCharts({ data }: { data: Dashboard }) {
  const t = useTranslations('Admin.dashboard');
  const [range, setRange] = useState<Range>(7);
  const [tabsRef, tabsState, tabsIndicator] = useTabIndicator<HTMLDivElement>(
    String(range),
    'rounded-full bg-cloud float-md',
  );
  // Asia/Bangkok calendar days from the shared helpers: the range ends today.
  const from = addDays(data.today, -(range - 1));
  const days = data.salesByDay.filter((d) => d.date >= from && d.date <= data.today);
  return (
    <section aria-labelledby="dashboard-daily" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="dashboard-daily" className="text-base font-medium text-ink">
            {t('dailyTitle')}
          </h2>
          <p className="text-xs text-muted">{t('chartNote')}</p>
        </div>
        <div
          ref={tabsRef}
          data-tabs={tabsState}
          role="group"
          aria-label={t('range')}
          className="relative flex gap-1"
        >
          {tabsIndicator}
          {RANGES.map((n) => (
            <ChipButton
              key={n}
              data-tab={String(n)}
              selected={range === n}
              onClick={() => setRange(n)}
              data-testid={`range-${n}`}
            >
              {t('rangeDays', { days: n })}
            </ChipButton>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <AdminPanel title={t('chartTitle')}>
          <SalesChart days={days} />
        </AdminPanel>
        <AdminPanel title={t('ordersChartTitle')}>
          <OrdersChart days={days} />
        </AdminPanel>
      </div>
    </section>
  );
}
