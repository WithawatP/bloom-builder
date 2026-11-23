'use client';

import type { OrderStatus, PricingBreakdown } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { Chip, type ChipDot } from '@/components/ui/Chip';
import { cn } from '@/lib/cn';
import { formatBaht } from '@/lib/money';

/** DESIGN.md §6: pending muted · paid olive · preparing salmon · out for delivery sky · delivered olive · cancelled/expired danger. */
const STATUS_DOT: Record<OrderStatus, ChipDot> = {
  pending_payment: 'muted',
  paid: 'olive',
  preparing: 'salmon',
  out_for_delivery: 'sky',
  delivered: 'olive',
  cancelled: 'danger',
  expired: 'danger',
};

export function OrderStatusChip({
  status,
  className,
}: {
  status: OrderStatus;
  className?: string;
}) {
  const t = useTranslations('OrderStatus');
  return (
    <Chip dot={STATUS_DOT[status]} className={className}>
      {t(status)}
    </Chip>
  );
}

/** Price lines: stems, paper, ribbon, arrangement, delivery (when known), total. */
export function PriceLines({
  pricing,
  deliveryLabel,
  className,
}: {
  pricing: PricingBreakdown;
  /** e.g. "Delivery (Bangkok)"; null before an address is chosen. */
  deliveryLabel: string | null;
  className?: string;
}) {
  const t = useTranslations('Checkout.price');
  const rows: [string, number | null][] = [
    [t('stems'), pricing.stemsSatang],
    [t('paper'), pricing.paperSatang],
    [t('ribbon'), pricing.ribbonSatang],
    [t('arrangement'), pricing.arrangementSatang],
    [deliveryLabel ?? t('deliveryPending'), deliveryLabel ? pricing.deliverySatang : null],
  ];
  return (
    <dl className={cn('flex flex-col gap-2 text-sm', className)}>
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">{label}</dt>
          <dd className="text-ink tabular-nums">{value === null ? '—' : formatBaht(value)}</dd>
        </div>
      ))}
      <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-line pt-3">
        <dt className="font-medium text-ink">{t('total')}</dt>
        <dd className="text-xl font-semibold text-price tabular-nums">
          {formatBaht(pricing.totalSatang)}
        </dd>
      </div>
    </dl>
  );
}
