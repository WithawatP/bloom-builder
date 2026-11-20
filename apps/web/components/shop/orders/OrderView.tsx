'use client';

import { type Locale, type Order, seedPalette } from '@bloom-builder/shared';
import { CircleCheck, Clock } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PageShell } from '@/components/shop/PageShell';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { LowPolyFlower } from '@/components/ui/LowPolyFlower';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { checkoutSession, type PendingPayment } from '@/lib/checkout/session';
import { formatDateTime, formatLongDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useOrder } from '@/lib/queries/orders';
import { routes } from '@/lib/routes';
import { rehydrateBouquet, useBuilderStore } from '@/stores/builder-store';
import { OrderStatusChip, PriceLines } from './order-ui';
import { PaymentPanel } from './PaymentPanel';

/** Empties the bouquet in progress (keeps paper/ribbon) once its order is paid. */
async function clearBuilder(): Promise<void> {
  await Promise.resolve(rehydrateBouquet());
  useBuilderStore.setState({ stems: [], history: [] });
}

/**
 * /orders/:id. Straight after checkout it is the payment screen (polling the order every 2 s):
 * paid → "order placed" with the order number, picture and delivery date, and the builder is
 * emptied; expired → say so, with a way to try again (the bouquet is still in the builder).
 * Later visits show the order's details and status timeline.
 */
export function OrderView({ id }: { id: string }) {
  const t = useTranslations('OrderPage');
  const order = useOrder(id);
  // Set by /checkout just before it came here; the first render is a skeleton either way, so
  // reading sessionStorage during the first client render cannot cause a hydration mismatch.
  const [payment] = useState<PendingPayment | null>(() => checkoutSession.payment(id));
  const fromCheckout = payment !== null;
  const cleaned = useRef(false);

  const status = order.data?.status;
  useEffect(() => {
    if (!fromCheckout || cleaned.current || !status || status === 'pending_payment') return;
    cleaned.current = true;
    checkoutSession.setPayment(null);
    if (status !== 'expired') {
      checkoutSession.setDraft(null);
      void clearBuilder();
    }
  }, [fromCheckout, status]);

  if (order.isPending) {
    return (
      <PageShell title={t('loadingTitle')}>
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">{t('loadingTitle')}</span>
          <Skeleton className="h-64 rounded-card" />
          <Skeleton className="h-40 rounded-card" />
        </div>
      </PageShell>
    );
  }
  if (order.isError) {
    const missing = isApiRequestError(order.error, 'NOT_FOUND');
    return (
      <PageShell title={t('notFoundTitle')}>
        <Panel>
          {missing ? (
            <EmptyState
              message={t('notFound')}
              action={
                <Link href={routes.orders} className={buttonClasses({ variant: 'secondary' })}>
                  {t('toOrders')}
                </Link>
              }
            />
          ) : (
            <FormAlert message={t('loadError')} />
          )}
        </Panel>
      </PageShell>
    );
  }

  const o = order.data;
  if (o.status === 'pending_payment') {
    return (
      <PageShell title={t('payTitle')}>
        <PaymentPanel order={o} payment={payment} />
      </PageShell>
    );
  }
  if (o.status === 'expired') {
    return (
      <PageShell title={o.payment.status === 'failed' ? t('failedTitle') : t('expiredTitle')}>
        <Panel className="flex flex-col items-center gap-4 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-cloud-2 text-danger">
            <Clock aria-hidden strokeWidth={1.8} className="size-7" />
          </span>
          <p className="max-w-md text-ink">
            {o.payment.status === 'failed' ? t('failedBody') : t('expiredBody')}
          </p>
          <p className="text-sm text-muted tabular-nums">{o.orderNo}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href={routes.checkout} className={buttonClasses()}>
              {t('tryAgain')}
            </Link>
            <Link href={routes.builder} className={buttonClasses({ variant: 'secondary' })}>
              {t('editBouquet')}
            </Link>
          </div>
        </Panel>
      </PageShell>
    );
  }

  return (
    <PageShell title={fromCheckout ? t('successTitle') : t('title', { orderNo: o.orderNo })}>
      {fromCheckout && <SuccessBanner order={o} />}
      <OrderDetails order={o} showHeader={!fromCheckout} />
    </PageShell>
  );
}

function SuccessBanner({ order }: { order: Order }) {
  const t = useTranslations('OrderPage');
  const locale = useLocale() as Locale;
  return (
    <Panel className="mb-4 flex flex-col items-center gap-3 text-center" aria-live="polite">
      <span className="grid size-14 place-items-center rounded-full bg-cloud-2 text-olive-text">
        <CircleCheck aria-hidden strokeWidth={1.8} className="size-7" />
      </span>
      <p className="text-lg font-medium text-ink">{t('successBody')}</p>
      <p className="text-sm text-muted">
        {t('orderNo')} <span className="font-medium text-ink tabular-nums">{order.orderNo}</span>
      </p>
      <p className="text-sm text-ink">
        {t('deliveryOn', {
          date: formatLongDate(order.delivery.date, locale),
          slot: formatSlot(order.delivery.slot),
        })}
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-1">
        <Link href={routes.orders} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          {t('toOrders')}
        </Link>
        <Link href={routes.builder} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
          {t('arrangeAnother')}
        </Link>
      </div>
    </Panel>
  );
}

function OrderDetails({ order, showHeader }: { order: Order; showHeader: boolean }) {
  const t = useTranslations('OrderPage');
  const tProvince = useTranslations('Province');
  const tStatus = useTranslations('OrderStatus');
  const locale = useLocale() as Locale;
  const a = order.delivery.address;

  const lines = useMemo(() => {
    const byFlower = new Map<string, { stem: Order['stems'][number]; count: number }>();
    for (const stem of order.stems) {
      const entry = byFlower.get(stem.flowerId);
      if (entry) entry.count += 1;
      else byFlower.set(stem.flowerId, { stem, count: 1 });
    }
    return [...byFlower.values()];
  }, [order.stems]);

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {order.snapshotImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={order.snapshotImageUrl}
            alt={t('snapshotAlt', { orderNo: order.orderNo })}
            width={800}
            height={800}
            className="aspect-square w-full rounded-card bg-cloud-2 object-cover sm:w-56"
          />
        ) : (
          <span className="grid aspect-square w-full place-items-center rounded-card bg-cloud-2 sm:w-56">
            <LowPolyFlower color={seedPalette.flowers.rosePink} className="size-20" />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {showHeader && (
            <div className="flex flex-wrap items-center gap-2">
              <OrderStatusChip status={order.status} />
              <span className="text-xs text-muted">
                {t('placedAt', { at: formatDateTime(order.createdAt, locale) })}
              </span>
            </div>
          )}
          <ul className="flex flex-col gap-2 text-sm">
            {lines.map(({ stem, count }) => (
              <li key={stem.flowerId} className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2 text-ink">
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-full"
                    style={{ backgroundColor: stem.colorHex }}
                  />
                  <span className="truncate">
                    {stem.name[locale]} ×{count}
                  </span>
                </span>
                <span className="text-muted tabular-nums">
                  {formatBaht(stem.unitPriceSatang * count)}
                </span>
              </li>
            ))}
            {[
              [t('paper', { name: order.paper.name[locale] }), order.paper] as const,
              [t('ribbon', { name: order.ribbon.name[locale] }), order.ribbon] as const,
            ].map(([label, option]) => (
              <li
                key={option.optionId + label}
                className="flex items-baseline justify-between gap-3"
              >
                <span className="flex min-w-0 items-center gap-2 text-ink">
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: option.colorHex }}
                  />
                  <span className="truncate">{label}</span>
                </span>
                <span className="text-muted tabular-nums">{formatBaht(option.priceSatang)}</span>
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-lg font-medium text-ink">{t('price')}</h2>
        <PriceLines
          pricing={order.pricing}
          deliveryLabel={t('deliveryFee', { province: tProvince(a.province) })}
        />
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-lg font-medium text-ink">{t('delivery')}</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted">{t('when')}</dt>
          <dd className="text-ink">
            {formatLongDate(order.delivery.date, locale)} · {formatSlot(order.delivery.slot)}
          </dd>
          <dt className="text-muted">{t('recipient')}</dt>
          <dd className="text-ink">
            {a.recipientName} · {a.recipientPhone}
          </dd>
          <dt className="text-muted">{t('address')}</dt>
          <dd className="text-ink">
            {a.line1} {a.subdistrict} {a.district} {tProvince(a.province)} {a.postcode}
            {a.note && <span className="block text-muted">{a.note}</span>}
          </dd>
          <dt className="text-muted">{t('card')}</dt>
          <dd className="whitespace-pre-line text-ink">
            {order.delivery.cardMessage ?? t('noCard')}
          </dd>
        </dl>
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-lg font-medium text-ink">{t('timeline')}</h2>
        <ol className="flex flex-col gap-3">
          {order.statusHistory.map((entry, i) => (
            <li key={`${entry.status}-${entry.at}`} className="flex items-start gap-3 text-sm">
              <span
                aria-hidden
                className={
                  i === order.statusHistory.length - 1
                    ? 'mt-1.5 size-2.5 shrink-0 rounded-full bg-olive'
                    : 'mt-1.5 size-2.5 shrink-0 rounded-full bg-line'
                }
              />
              <span className="flex flex-col">
                <span className="text-ink">{tStatus(entry.status)}</span>
                <span className="text-xs text-muted tabular-nums">
                  {formatDateTime(entry.at, locale)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
