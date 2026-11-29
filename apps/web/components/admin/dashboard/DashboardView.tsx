'use client';
import {
  DASHBOARD_SALES_DAYS,
  LOT_EXPIRING_SOON_DAYS,
  LOW_STOCK_STEMS,
  type Locale,
} from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { OrderStatusChip } from '@/components/shop/orders/order-ui';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatDateTime, formatMediumDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useDashboard } from '@/lib/queries/admin';
import { useErrorText } from '@/lib/errors';
import { adminCustomerPath, adminFlowerPath, adminOrderPath, adminRoutes } from '@/lib/routes';
import { AdminPageHeader, LoadError, Swatch, usePersonName } from '../ui';
import { Card, Empty, RowLink, SalesTile, CustomersTile, DailyCharts } from './DashboardTiles';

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
