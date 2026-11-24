'use client';

import {
  type Dashboard,
  DASHBOARD_SALES_DAYS,
  LOT_EXPIRING_SOON_DAYS,
  LOW_STOCK_STEMS,
  type Locale,
} from '@bloom-builder/shared';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { OrderStatusChip } from '@/components/shop/orders/order-ui';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMediumDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useDashboard } from '@/lib/queries/admin';
import { useErrorText } from '@/lib/errors';
import { adminCustomerPath, adminFlowerPath, adminOrderPath, adminRoutes } from '@/lib/routes';
import { AdminPageHeader, AdminPanel, LoadError, Swatch, usePersonName } from '../ui';
import { SalesChart } from './SalesChart';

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
  return (
    <Link
      href={href}
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-card bg-cloud p-4 shadow-sm transition-[translate] hover:-translate-y-px md:p-5',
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
        {formatBaht(figure.totalSatang)}
      </span>
      <span className="text-xs text-muted tabular-nums">
        {t('ordersCount', { count: figure.orders })}
      </span>
    </Link>
  );
}

/**
 * /admin (docs/SPEC.md §8 Dashboard): sales today / 7 / 30 days + a 30-day line, orders by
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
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
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <AdminPanel className="lg:col-span-2" title={t('chartTitle')}>
              <p className="-mt-2 mb-2 text-xs text-muted">{t('chartNote')}</p>
              <SalesChart days={data.salesByDay} />
            </AdminPanel>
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
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
