'use client';

import {
  DEFAULT_ORDER_SORT,
  type Locale,
  ORDER_SORTS,
  type OrderSort,
  seedPalette,
} from '@bloom-builder/shared';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useId } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { Select } from '@/components/ui/Input';
import { LowPolyFlower } from '@/components/ui/LowPolyFlower';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link, useRouter } from '@/i18n/navigation';
import { formatShortDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useOrders } from '@/lib/queries/orders';
import { orderPath, routes } from '@/lib/routes';
import { OrderStatusChip } from './order-ui';

function isOrderSort(value: string | null): value is OrderSort {
  return (ORDER_SORTS as readonly (string | null)[]).includes(value);
}

/**
 * /account/orders (M4.3): paid orders and later, as cloud cards like the other account pages
 * (two per row on desktop), sorted by the api. The sort lives in the URL (`?sort=`, left out for
 * the default "newest"), so a reload or a shared link keeps it.
 */
export function OrderList() {
  const t = useTranslations('Orders');
  const tCommon = useTranslations('Common');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const params = useSearchParams();
  const sortId = useId();
  const requested = params.get('sort');
  const sort: OrderSort = isOrderSort(requested) ? requested : DEFAULT_ORDER_SORT;
  const orders = useOrders(sort);

  function changeSort(next: OrderSort) {
    router.replace(
      { pathname: routes.orders, query: next === DEFAULT_ORDER_SORT ? {} : { sort: next } },
      { scroll: false },
    );
  }

  let body;
  if (orders.isPending) {
    body = (
      <div role="status" className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <span className="sr-only">{tCommon('loading')}</span>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[120px] rounded-card" />
        ))}
      </div>
    );
  } else if (orders.isError) {
    body = (
      <Panel className="flex flex-col items-start gap-4">
        <FormAlert message={t('loadError')} className="w-full" />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void orders.refetch()}
          loading={orders.isFetching}
        >
          {tCommon('retry')}
        </Button>
      </Panel>
    );
  } else if (orders.data.length === 0) {
    body = (
      <Panel>
        <EmptyState
          message={t('empty')}
          action={
            <Link href={routes.builder} className={buttonClasses({ variant: 'secondary' })}>
              {t('startArranging')}
            </Link>
          }
        />
      </Panel>
    );
  } else {
    body = (
      <ul
        aria-label={t('title')}
        aria-busy={orders.isPlaceholderData || undefined}
        className="grid gap-4 lg:grid-cols-2 lg:gap-6"
      >
        {orders.data.map((order) => {
          const { weekday, day } = formatShortDate(order.deliveryDate, locale);
          return (
            <li key={order.id}>
              <Link
                href={orderPath(order.id)}
                className="flex h-full items-center gap-4 rounded-card bg-cloud p-4 float-sm transition-[translate,box-shadow] hover:-translate-y-px hover:float-md active:translate-y-px md:p-5"
              >
                {order.snapshotImageUrl ? (
                  // Snapshot from the api / Vercel Blob; plain img keeps any host working.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={order.snapshotImageUrl}
                    alt=""
                    width={80}
                    height={80}
                    loading="lazy"
                    className="size-20 shrink-0 rounded-[18px] bg-cloud-2 object-cover"
                  />
                ) : (
                  <span className="grid size-20 shrink-0 place-items-center rounded-[18px] bg-cloud-2">
                    <LowPolyFlower color={seedPalette.flowers.rosePink} className="size-10" />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  {/* Order no row: the status badge sits at its right end, like the default
                      badge on an address card (M4.4). */}
                  <span className="flex min-h-7 items-center gap-2">
                    <span className="min-w-0 flex-1 font-medium text-ink tabular-nums">
                      {order.orderNo}
                    </span>
                    <OrderStatusChip status={order.status} className="shrink-0" />
                  </span>
                  <span className="text-sm text-muted">
                    {t('deliveryOn', {
                      date: `${weekday} ${day}`,
                      // "12:00–15:00" stays on one line (word joiners round the dash).
                      slot: formatSlot(order.deliverySlot).replace('–', '\u2060–\u2060'),
                    })}
                  </span>
                  <span className="text-sm text-muted">
                    {t('stems', { count: order.stemCount })} ·{' '}
                    <span className="font-medium text-price tabular-nums">
                      {formatBaht(order.totalSatang)}
                    </span>
                  </span>
                </span>
                <ChevronRight
                  aria-hidden
                  strokeWidth={1.8}
                  className="size-5 shrink-0 text-muted"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  const hasOrders = orders.isSuccess && orders.data.length > 0;
  return (
    <section aria-labelledby="orders-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="orders-heading" className="text-h2-sm font-medium md:text-xl">
            {t('title')}
          </h2>
          {hasOrders && (
            <p className="text-xs text-muted">{t('count', { count: orders.data.length })}</p>
          )}
        </div>
        {hasOrders && (
          <div className="flex items-center gap-3">
            <label htmlFor={sortId} className="text-sm whitespace-nowrap text-muted">
              {t('sortLabel')}
            </label>
            <Select
              id={sortId}
              value={sort}
              onChange={(event) => changeSort(event.target.value as OrderSort)}
              className="h-11 min-w-44"
            >
              {ORDER_SORTS.map((value) => (
                <option key={value} value={value}>
                  {t(`sort.${value}`)}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
      {body}
    </section>
  );
}
