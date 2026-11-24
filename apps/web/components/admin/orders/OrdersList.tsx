'use client';

import {
  ADMIN_ORDER_SORTS,
  type AdminOrderListQuery,
  type AdminOrderSort,
  type AdminOrderSummary,
  DELIVERY_PROVINCES,
  isIsoDate,
  type Locale,
  ORDER_STATUSES,
  type OrderStatus,
} from '@bloom-builder/shared';
import { CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { BouquetSnapshot } from '@/components/shop/orders/BouquetSnapshot';
import { OrderStatusChip } from '@/components/shop/orders/order-ui';
import { ChipButton } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Link } from '@/i18n/navigation';
import { useErrorText } from '@/lib/errors';
import { formatMediumDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAdminOrders } from '@/lib/queries/admin';
import { adminOrderPath } from '@/lib/routes';
import {
  AdminPageHeader,
  DataTable,
  FilterSelect,
  LoadError,
  Pagination,
  SearchBox,
  TableSkeleton,
  Td,
  Th,
  usePersonName,
} from '../ui';
import { useUrlState } from '../use-url-state';

/** The URL's filters, checked against the shared enums (unknown values are ignored). */
function readQuery(p: Record<string, string>): AdminOrderListQuery {
  const page = Number(p.page);
  return {
    status: (ORDER_STATUSES as readonly string[]).includes(p.status ?? '')
      ? (p.status as OrderStatus)
      : undefined,
    province: (DELIVERY_PROVINCES as readonly string[]).includes(p.province ?? '')
      ? (p.province as AdminOrderListQuery['province'])
      : undefined,
    deliveryDate: p.deliveryDate && isIsoDate(p.deliveryDate) ? p.deliveryDate : undefined,
    q: p.q || undefined,
    needsRefund: p.needsRefund === 'true' ? 'true' : undefined,
    sort: (ADMIN_ORDER_SORTS as readonly string[]).includes(p.sort ?? '')
      ? (p.sort as AdminOrderSort)
      : undefined,
    page: Number.isInteger(page) && page > 1 ? page : undefined,
  };
}

function RefundFlag({ order }: { order: AdminOrderSummary }) {
  const t = useTranslations('Admin.orders');
  if (!order.needsRefund) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-danger">
      <CircleAlert aria-hidden strokeWidth={2} className="size-3.5" />
      {order.paidAfterExpiry ? t('flagPaidAfterExpiry') : t('flagRefund')}
    </span>
  );
}

/**
 * /admin/orders (docs/SPEC.md §8): filter by status, delivery date and province, search by order
 * number or email, sorted by delivery (nearest first by default). Filters live in the URL so
 * dashboard cards link here pre-filtered. A table on tablets and up, cards on phones.
 */
export function OrdersList() {
  const t = useTranslations('Admin.orders');
  const tStatus = useTranslations('OrderStatus');
  const tProvince = useTranslations('Province');
  const personName = usePersonName();
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const [params, set] = useUrlState();
  const query = readQuery(params);
  const { data, error, refetch, isPending } = useAdminOrders(query);

  return (
    <>
      <AdminPageHeader title={t('title')} description={t('description')} />

      <div className="mb-4 flex flex-col gap-3">
        <SearchBox
          value={query.q ?? ''}
          onSearch={(q) => set({ q })}
          label={t('search')}
          placeholder={t('searchPlaceholder')}
          className="md:max-w-md"
        />
        <div className="grid grid-cols-2 gap-3 md:flex md:flex-wrap md:items-end">
          <FilterSelect
            label={t('status')}
            value={query.status ?? ''}
            onChange={(status) => set({ status })}
            options={[
              { value: '', label: t('statusActive') },
              ...ORDER_STATUSES.map((s) => ({ value: s, label: tStatus(s) })),
            ]}
          />
          <FilterSelect
            label={t('province')}
            value={query.province ?? ''}
            onChange={(province) => set({ province })}
            options={[
              { value: '', label: t('allProvinces') },
              ...DELIVERY_PROVINCES.map((p) => ({ value: p, label: tProvince(p) })),
            ]}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor="admin-delivery-date" className="text-xs text-muted">
              {t('deliveryDate')}
            </label>
            <input
              id="admin-delivery-date"
              type="date"
              value={query.deliveryDate ?? ''}
              onChange={(e) => set({ deliveryDate: e.target.value })}
              className="h-11 rounded-field border border-line bg-cloud px-3 text-base text-ink focus-visible:border-olive md:text-sm"
            />
          </div>
          <FilterSelect
            label={t('sort')}
            value={query.sort ?? 'delivery_nearest'}
            onChange={(sort) => set({ sort: sort === 'delivery_nearest' ? '' : sort })}
            options={ADMIN_ORDER_SORTS.map((s) => ({ value: s, label: t(`sorts.${s}`) }))}
          />
          <ChipButton
            selected={query.needsRefund === 'true'}
            onClick={() => set({ needsRefund: query.needsRefund === 'true' ? '' : 'true' })}
            className="col-span-2 justify-self-start"
          >
            <CircleAlert aria-hidden strokeWidth={1.8} className="size-4" />
            {t('needsRefundFilter')}
          </ChipButton>
        </div>
      </div>

      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : isPending || !data ? (
        <TableSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <>
          {/* Phones: cards */}
          <ul className="flex flex-col gap-3 md:hidden" aria-label={t('title')}>
            {data.items.map((o) => (
              <li key={o.id}>
                <Link
                  href={adminOrderPath(o.id)}
                  className="flex gap-3 rounded-card bg-cloud p-3 shadow-sm"
                >
                  <BouquetSnapshot
                    src={o.snapshotImageUrl}
                    alt=""
                    size={64}
                    className="size-16 shrink-0 rounded-field object-cover"
                    iconClassName="size-8"
                    loading="lazy"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium tabular-nums">{o.orderNo}</span>
                      <OrderStatusChip status={o.status} />
                    </div>
                    <span className="truncate text-xs text-muted">{personName(o.customer)}</span>
                    <span className="text-xs text-muted">
                      {formatMediumDate(o.deliveryDate, locale)} · {formatSlot(o.deliverySlot)} ·{' '}
                      {tProvince(o.province)}
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <RefundFlag order={o} />
                      <span className="ml-auto text-sm font-medium tabular-nums">
                        {formatBaht(o.totalSatang)}
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Tablet and up: table. Narrow (portrait iPad): no picture, the province under the
              date, no email — order, customer, delivery, total and status always show. */}
          <DataTable label={t('title')} className="hidden md:block">
            <thead>
              <tr>
                <Th className="w-16 @max-3xl:hidden">
                  <span className="sr-only">{t('picture')}</span>
                </Th>
                <Th>{t('orderNo')}</Th>
                <Th>{t('customer')}</Th>
                <Th>{t('delivery')}</Th>
                <Th className="@max-4xl:hidden">{t('province')}</Th>
                <Th className="text-right">{t('total')}</Th>
                <Th>{t('status')}</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((o) => (
                <tr key={o.id} className="relative hover:bg-cloud-2/60">
                  <Td className="py-1 @max-3xl:hidden">
                    <BouquetSnapshot
                      src={o.snapshotImageUrl}
                      alt=""
                      size={40}
                      className="size-10 rounded-[10px] object-cover"
                      iconClassName="size-5"
                      loading="lazy"
                    />
                  </Td>
                  <Td>
                    <div className="flex flex-col">
                      {/* The link covers the row (stretched). */}
                      <Link
                        href={adminOrderPath(o.id)}
                        className="font-medium tabular-nums after:absolute after:inset-0 hover:underline"
                      >
                        {o.orderNo}
                      </Link>
                      <RefundFlag order={o} />
                    </div>
                  </Td>
                  <Td>
                    <div className="flex max-w-56 flex-col">
                      <span className="truncate">{personName(o.customer)}</span>
                      {!o.customer.deleted && (
                        <span className="truncate text-xs text-muted @max-4xl:hidden">
                          {o.customer.email}
                        </span>
                      )}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {formatMediumDate(o.deliveryDate, locale)}
                    <span className="block text-xs text-muted">
                      {formatSlot(o.deliverySlot)}
                      <span className="@4xl:hidden"> · {tProvince(o.province)}</span>
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap @max-4xl:hidden">{tProvince(o.province)}</Td>
                  <Td className="text-right tabular-nums">{formatBaht(o.totalSatang)}</Td>
                  <Td>
                    <OrderStatusChip status={o.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPage={(page) => set({ page })}
          />
        </>
      )}
    </>
  );
}
