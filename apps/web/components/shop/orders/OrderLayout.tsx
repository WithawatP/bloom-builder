'use client';

import type { Locale, Order } from '@bloom-builder/shared';
import { ChevronDown, CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';
import { PageShell } from '@/components/shop/PageShell';
import { buttonClasses } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMediumDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { routes } from '@/lib/routes';
import { type BouquetLine, BouquetLines } from './BouquetLines';
import { BouquetSnapshot } from './BouquetSnapshot';
import { OrderStatusChip, PriceLines } from './order-ui';
import { OrderTimeline } from './OrderTimeline';

export function OrderLayout({
  order,
  title,
  showOrderNo = false,
  showCard = false,
  stateOnDesktop = true,
  children,
}: {
  order: Order;
  title: string;
  /** The title does not carry the order number (payment / result screens). */
  showOrderNo?: boolean;
  /** The card message among the key facts (the detail page). */
  showCard?: boolean;
  /** false: `children` is for phones only (desktop says it in the band at the top). */
  stateOnDesktop?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations('OrderPage');
  const tProvince = useTranslations('Province');
  const locale = useLocale() as Locale;
  const a = order.delivery.address;
  const stopped = order.status === 'expired' || order.status === 'cancelled';
  const placedAt = t('placedAt', { at: formatDateTime(order.createdAt, locale) });

  const lines = useMemo<BouquetLine[]>(() => {
    const byFlower = new Map<string, { stem: Order['stems'][number]; count: number }>();
    for (const stem of order.stems) {
      const entry = byFlower.get(stem.flowerId);
      if (entry) entry.count += 1;
      else byFlower.set(stem.flowerId, { stem, count: 1 });
    }
    return [
      ...[...byFlower.values()].map(({ stem, count }) => ({
        key: stem.flowerId,
        label: `${stem.name[locale]} ×${count}`,
        colorHex: stem.colorHex,
        shape: 'dot' as const,
        priceSatang: stem.unitPriceSatang * count,
      })),
      {
        key: `paper-${order.paper.optionId}`,
        label: t('paper', { name: order.paper.name[locale] }),
        colorHex: order.paper.colorHex,
        shape: 'square' as const,
        priceSatang: order.paper.priceSatang,
      },
      {
        key: `ribbon-${order.ribbon.optionId}`,
        label: t('ribbon', { name: order.ribbon.name[locale] }),
        colorHex: order.ribbon.colorHex,
        shape: 'square' as const,
        priceSatang: order.ribbon.priceSatang,
      },
    ];
  }, [order, locale, t]);

  return (
    <PageShell title={title} wide>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-6">
        {/* The bouquet: medium on phones, the hero of the page on desktop. */}
        <div className="lg:sticky lg:top-24">
          <BouquetSnapshot
            src={order.snapshotImageUrl}
            alt={t('snapshotAlt', { orderNo: order.orderNo })}
            size={800}
            className="mx-auto aspect-square w-44 rounded-card float-sm sm:w-56 lg:w-full"
            iconClassName="size-20 lg:size-28"
          />
        </div>

        <Panel as="div" className="flex min-w-0 flex-col gap-5">
          {/* Desktop: where the order is, first — the stepper, or a band when it stopped. */}
          <div className="flex flex-col gap-3 max-lg:hidden">
            {stopped ? <StoppedBand order={order} /> : <OrderTimeline order={order} hideHeading />}
            <p className="text-xs text-muted">
              <span className="tabular-nums">{order.orderNo}</span> · {placedAt}
            </p>
          </div>
          {/* Phones: status chip and order number. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:hidden">
            <OrderStatusChip status={order.status} />
            {showOrderNo && (
              <span className="text-sm font-medium text-ink tabular-nums">{order.orderNo}</span>
            )}
            <span className="text-xs text-muted">{placedAt}</span>
          </div>

          {children && (stateOnDesktop ? children : <div className="lg:hidden">{children}</div>)}

          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 border-t border-line pt-4 text-sm">
            <dt className="text-muted">{t('when')}</dt>
            <dd className="text-ink tabular-nums">
              {formatMediumDate(order.delivery.date, locale)} · {formatSlot(order.delivery.slot)}
            </dd>
            <dt className="text-muted">{t('deliverTo')}</dt>
            <dd className="flex flex-col gap-0.5">
              <span className="text-ink">
                {a.recipientName} · <span className="tabular-nums">{a.recipientPhone}</span>
              </span>
              <span className="text-muted">
                {a.line1} {a.subdistrict} {a.district} {tProvince(a.province)} {a.postcode}
              </span>
              {a.note && <span className="text-muted">{a.note}</span>}
            </dd>
            {showCard && (
              <>
                <dt className="text-muted">{t('card')}</dt>
                <dd className="whitespace-pre-line text-ink">
                  {order.delivery.cardMessage ?? t('noCard')}
                </dd>
              </>
            )}
            <dt className="self-center text-muted">{t('total')}</dt>
            <dd>
              <PriceDetails order={order} />
            </dd>
          </dl>

          <section
            aria-labelledby="lines-heading"
            className="flex flex-col gap-2 border-t border-line pt-4"
          >
            <h2 id="lines-heading" className="text-sm font-medium text-muted">
              {t('items', { count: order.stems.length })}
            </h2>
            <BouquetLines lines={lines} />
          </section>

          <OrderTimeline order={order} className="border-t border-line pt-4 lg:hidden" />
        </Panel>
      </div>
    </PageShell>
  );
}

/**
 * Desktop, expired or cancelled order: one soft danger band in place of the stepper ("payment time
 * ran out · the flowers went back"), with "try again" when it stopped at payment.
 */
function StoppedBand({ order }: { order: Order }) {
  const t = useTranslations('OrderPage');
  const reason =
    order.status === 'cancelled'
      ? 'cancelled'
      : order.payment.status === 'failed'
        ? 'failed'
        : 'expired';
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-field bg-danger/8 px-4 py-3">
      <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-danger">
        <CircleAlert aria-hidden strokeWidth={2} className="size-5 shrink-0" />
        <span>{t(`stopped.${reason}`)}</span>
      </p>
      {reason !== 'cancelled' && (
        <div className="flex gap-2">
          <Link href={routes.builder} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
            {t('editBouquet')}
          </Link>
          <Link href={routes.checkout} className={buttonClasses({ size: 'sm' })}>
            {t('tryAgain')}
          </Link>
        </div>
      )}
    </div>
  );
}

/** "฿500 · price details ▾" — the total, with the breakdown folded under it. */
function PriceDetails({ order }: { order: Order }) {
  const t = useTranslations('OrderPage');
  const tProvince = useTranslations('Province');
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="text-xl font-semibold text-price tabular-nums">
          {formatBaht(order.pricing.totalSatang)}
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="price-details"
          onClick={() => setOpen((v) => !v)}
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-field px-2 text-sm text-muted transition-colors hover:text-ink"
        >
          {t('priceDetails')}
          <ChevronDown
            aria-hidden
            strokeWidth={2}
            className={cn(
              'size-4 transition-transform duration-200 motion-reduce:transition-none',
              open && 'rotate-180',
            )}
          />
        </button>
      </div>
      <div id="price-details" hidden={!open}>
        <PriceLines
          pricing={order.pricing}
          deliveryLabel={t('deliveryFee', {
            province: tProvince(order.delivery.address.province),
          })}
          className="rounded-field bg-cloud-2 p-3"
        />
      </div>
    </div>
  );
}

export function StateMessage({
  icon,
  tone,
  body,
  actions,
  live = false,
}: {
  icon: ReactNode;
  tone: 'success' | 'danger';
  body: string;
  actions: ReactNode;
  live?: boolean;
}) {
  return (
    <div className="flex items-start gap-4" aria-live={live ? 'polite' : undefined}>
      <span
        className={cn(
          'grid size-12 shrink-0 place-items-center rounded-full bg-cloud-2',
          tone === 'success' ? 'text-olive-text' : 'text-danger',
        )}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-ink">{body}</p>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </div>
  );
}
