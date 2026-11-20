'use client';

import { type Locale, seedPalette } from '@bloom-builder/shared';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { LowPolyFlower } from '@/components/ui/LowPolyFlower';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link } from '@/i18n/navigation';
import { formatShortDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useOrders } from '@/lib/queries/orders';
import { orderPath, routes } from '@/lib/routes';
import { OrderStatusChip } from './order-ui';

/** /orders: paid orders and later, newest first (DESIGN.md §9: one column, cloud cards). */
export function OrderList() {
  const t = useTranslations('Orders');
  const tCommon = useTranslations('Common');
  const locale = useLocale() as Locale;
  const orders = useOrders();

  if (orders.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">{tCommon('loading')}</span>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-card" />
        ))}
      </div>
    );
  }
  if (orders.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <FormAlert message={t('loadError')} className="w-full" />
        <Button variant="secondary" size="sm" onClick={() => void orders.refetch()}>
          {tCommon('retry')}
        </Button>
      </div>
    );
  }
  if (orders.data.length === 0) {
    return (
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
  }

  return (
    <ul aria-label={t('title')} className="flex flex-col gap-3">
      {orders.data.map((order) => {
        const { weekday, day } = formatShortDate(order.deliveryDate, locale);
        return (
          <li key={order.id}>
            <Link
              href={orderPath(order.id)}
              className="flex items-center gap-4 rounded-card bg-cloud p-3 float-sm transition-[translate,box-shadow] hover:-translate-y-px hover:float-md active:translate-y-px"
            >
              {order.snapshotImageUrl ? (
                // Snapshot from the api / Cloudinary; plain img keeps any host working.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={order.snapshotImageUrl}
                  alt=""
                  width={72}
                  height={72}
                  loading="lazy"
                  className="size-[72px] shrink-0 rounded-[18px] bg-cloud-2 object-cover"
                />
              ) : (
                <span className="grid size-[72px] shrink-0 place-items-center rounded-[18px] bg-cloud-2">
                  <LowPolyFlower color={seedPalette.flowers.rosePink} className="size-10" />
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink tabular-nums">{order.orderNo}</span>
                  <OrderStatusChip status={order.status} />
                </span>
                <span className="text-sm text-muted">
                  {t('deliveryOn', {
                    date: `${weekday} ${day}`,
                    slot: formatSlot(order.deliverySlot),
                  })}
                </span>
                <span className="text-sm text-muted">
                  {t('stems', { count: order.stemCount })} ·{' '}
                  <span className="font-medium text-price tabular-nums">
                    {formatBaht(order.totalSatang)}
                  </span>
                </span>
              </span>
              <ChevronRight aria-hidden strokeWidth={1.8} className="size-5 shrink-0 text-muted" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
