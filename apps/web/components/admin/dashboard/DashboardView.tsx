'use client';

import {
  addDays,
  type Dashboard,
  DASHBOARD_SALES_DAYS,
  LOT_EXPIRING_SOON_DAYS,
  LOW_STOCK_STEMS,
  type Locale,
} from '@bloom-builder/shared';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { OrderStatusChip } from '@/components/shop/orders/order-ui';
import { ChipButton } from '@/components/ui/Chip';
import { useTabIndicator } from '@/components/ui/TabIndicator';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMediumDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { motionMs } from '@/lib/motion/easing';
import { useAnimatedNumber } from '@/lib/motion/use-animated-number';
import { useDashboard } from '@/lib/queries/admin';
import { useErrorText } from '@/lib/errors';
import { adminCustomerPath, adminFlowerPath, adminOrderPath, adminRoutes } from '@/lib/routes';
import { AdminPageHeader, AdminPanel, LoadError, Swatch, usePersonName } from '../ui';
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
function Card({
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

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-sm text-muted">{children}</p>;
}

/** Row link inside a card list. */
function RowLink({ href, children }: { href: string; children: ReactNode }) {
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
function SalesTile({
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
function CustomersTile({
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
function DailyCharts({ data }: { data: Dashboard }) {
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

/**
 * /admin (docs/SPEC.md §8 Dashboard): sales today / 7 / 30 days and new customers (counting up
 * from 0, M5.4), daily sales and orders over 7 or 30 days (animated SVG charts), orders by
 * status, best sellers, low stock, lots expiring within 2 days, waste, new customers and refunds
 * owed. Every card links to the page it summarises, already filtered.
 */
export function DashboardView() {
  const t = useTranslations('Admin.dashboard');
  const personName = usePersonName();
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const { data, error, refetch, isPending } = useDashboard();

  return (
    <>
      <AdminPageHeader
        title={t('title')}
        description={data ? t('subtitle', { date: formatMediumDate(data.today, locale) }) : null}
      />
      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : isPending || !data ? (
        <div className="grid gap-4 md:grid-cols-3" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-card" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            <SalesTile
              hero
              className="col-span-2 sm:col-span-1"
              label={t('salesToday')}
              figure={data.sales.today}
              href={`${adminRoutes.orders}?sort=newest`}
            />
            <SalesTile
              label={t('sales7')}
              figure={data.sales.last7Days}
              href={`${adminRoutes.orders}?sort=newest`}
            />
            <SalesTile
              label={t('sales30', { days: DASHBOARD_SALES_DAYS })}
              figure={data.sales.last30Days}
              href={`${adminRoutes.orders}?sort=newest`}
            />
            <CustomersTile
              className="col-span-2 sm:col-span-1"
              figure={data.newCustomers}
              href={`${adminRoutes.customers}?sort=newest`}
            />
          </div>

          <DailyCharts data={data} />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Card title={t('byStatus')} href={adminRoutes.orders} linkLabel={t('seeOrders')}>
              <ul className="flex flex-col">
                {data.ordersByStatus.map((s) => (
                  <RowLink key={s.status} href={`${adminRoutes.orders}?status=${s.status}`}>
                    <OrderStatusChip status={s.status} />
                    <span className="ml-auto font-medium tabular-nums">{s.count}</span>
                  </RowLink>
                ))}
              </ul>
            </Card>

            <Card
              title={t('refunds')}
              href={`${adminRoutes.orders}?needsRefund=true`}
              linkLabel={t('seeAll')}
            >
              {data.refunds.count === 0 ? (
                <Empty>{t('refundsNone')}</Empty>
              ) : (
                <>
                  <p className="mb-2 text-sm text-danger">
                    {t('refundsSummary', {
                      count: data.refunds.count,
                      total: formatBaht(data.refunds.totalSatang),
                    })}
                  </p>
                  <ul>
                    {data.refunds.recent.map((o) => (
                      <RowLink key={o.id} href={adminOrderPath(o.id)}>
                        <span className="font-medium tabular-nums">{o.orderNo}</span>
                        <span className="truncate text-muted">{personName(o.customer)}</span>
                        <span className="ml-auto tabular-nums">{formatBaht(o.totalSatang)}</span>
                      </RowLink>
                    ))}
                  </ul>
                </>
              )}
            </Card>

            <Card title={t('topFlowers')} href={adminRoutes.flowers} linkLabel={t('seeFlowers')}>
              {data.topFlowers.length === 0 ? (
                <Empty>{t('topFlowersNone')}</Empty>
              ) : (
                <ol>
                  {data.topFlowers.map((f, i) => (
                    <RowLink key={f.flowerId} href={adminFlowerPath(f.flowerId)}>
                      <span className="w-4 text-muted tabular-nums">{i + 1}</span>
                      <Swatch color={f.colorHex} />
                      <span className="truncate">{f.name[locale]}</span>
                      <span className="ml-auto text-muted tabular-nums">
                        {t('stems', { count: f.stems })}
                      </span>
                      <span className="w-20 text-right tabular-nums">
                        {formatBaht(f.revenueSatang)}
                      </span>
                    </RowLink>
                  ))}
                </ol>
              )}
            </Card>

            <Card
              title={t('lowStock')}
              href={`${adminRoutes.flowers}?view=low`}
              linkLabel={t('seeAll')}
            >
              <p className="-mt-2 mb-1 text-xs text-muted">
                {t('lowStockNote', { n: LOW_STOCK_STEMS })}
              </p>
              {data.lowStock.length === 0 ? (
                <Empty>{t('lowStockNone')}</Empty>
              ) : (
                <ul>
                  {data.lowStock.map((f) => (
                    <RowLink key={f.flowerId} href={adminFlowerPath(f.flowerId)}>
                      <Swatch color={f.colorHex} />
                      <span className="truncate">{f.name[locale]}</span>
                      <span
                        className={
                          f.sellableTomorrow === 0
                            ? 'ml-auto text-danger tabular-nums'
                            : 'ml-auto tabular-nums'
                        }
                      >
                        {f.sellableTomorrow === 0
                          ? t('soldOut')
                          : t('stemsLeft', { count: f.sellableTomorrow })}
                      </span>
                    </RowLink>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title={t('expiring', { days: LOT_EXPIRING_SOON_DAYS })}
              href={`${adminRoutes.flowers}?view=expiring`}
              linkLabel={t('seeAll')}
            >
              {data.expiringLots.length === 0 ? (
                <Empty>{t('expiringNone')}</Empty>
              ) : (
                <ul>
                  {data.expiringLots.map((l) => (
                    <RowLink key={l.lotId} href={adminFlowerPath(l.flowerId)}>
                      <Swatch color={l.colorHex} />
                      <span className="truncate">{l.name[locale]}</span>
                      <span className="ml-auto text-muted">
                        {t('lastFreshDay', { date: formatMediumDate(l.expiresAt, locale) })}
                      </span>
                      <span className="w-14 text-right tabular-nums">
                        {t('stems', { count: l.quantityRemaining })}
                      </span>
                    </RowLink>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title={t('waste', { days: DASHBOARD_SALES_DAYS })}
              href={`${adminRoutes.flowers}?view=waste`}
              linkLabel={t('seeAll')}
            >
              <p className="mb-2 text-sm">
                <span className="text-xl font-semibold tabular-nums">
                  {t('stems', { count: data.waste.stems })}
                </span>{' '}
                <span className="text-muted">
                  {t('wasteValue', { value: formatBaht(data.waste.valueSatang) })}
                </span>
              </p>
              <p className="mb-2 text-xs text-muted">
                {t('wasteNote', { written: data.waste.writtenOffStems })}
              </p>
              <ul>
                {data.waste.lots.slice(0, 4).map((l) => (
                  <RowLink key={l.lotId} href={adminFlowerPath(l.flowerId)}>
                    <Swatch color={l.colorHex} />
                    <span className="truncate">{l.name[locale]}</span>
                    <span className="ml-auto text-muted">
                      {t('expiredOn', { date: formatMediumDate(l.expiresAt, locale) })}
                    </span>
                    <span className="w-14 text-right tabular-nums">
                      {t('stems', { count: l.quantityRemaining })}
                    </span>
                  </RowLink>
                ))}
              </ul>
            </Card>

            <Card
              title={t('newCustomers')}
              href={`${adminRoutes.customers}?sort=newest`}
              linkLabel={t('seeAll')}
            >
              <p className="mb-2 text-sm text-muted">
                {t('newCustomersSummary', {
                  week: data.newCustomers.last7Days,
                  month: data.newCustomers.last30Days,
                })}
              </p>
              <ul>
                {data.newCustomers.recent.map((c) => (
                  <RowLink key={c.id} href={adminCustomerPath(c.id)}>
                    <span className="truncate">{c.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted">
                      {formatDateTime(c.createdAt, locale)}
                    </span>
                  </RowLink>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
