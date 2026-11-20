'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { formatBaht } from '@/lib/money';
import { CartIcon, FlowerIcon } from './icons';

export interface TotalBarProps {
  stemCount: number;
  /** Preview total in satang (null while the bouquet is empty). */
  totalSatang: number | null;
  onOrder: () => void;
  /** Taking the snapshot / leaving for checkout. */
  busy?: boolean;
  className?: string;
}

/**
 * DESIGN.md §6 Total bar — a game-shop capsule: peach pill with a flower chip (stem count badge),
 * "รวม ฿390", and a puffy round cart button overlapping its right end. 60px / 96px on desktop,
 * 50px / 76px below `lg`. The capsule keeps 16px between the price and the cart button.
 * Unavailable (empty bouquet): the capsule and button stay solid, only their icons and text turn
 * `muted`; the button is `aria-disabled` (still focusable, so the reason below is reachable).
 */
export function TotalBar({
  stemCount,
  totalSatang,
  onOrder,
  busy = false,
  className,
}: TotalBarProps) {
  const t = useTranslations('Builder');
  const total = formatBaht(totalSatang ?? 0);
  const canOrder = stemCount > 0 && totalSatang !== null;
  const reasonId = 'builder-total-note';
  const tone = canOrder ? 'text-ink' : 'text-muted';

  return (
    <div className={cn('flex flex-col items-center desk:items-end', className)}>
      <div className="relative inline-flex items-center py-[13px] pr-4 desk:py-[18px] desk:pr-5">
        {/* Right padding = the part of the cart button over the capsule (60 / 76px) + 16px. */}
        <div className="flex h-[50px] items-center gap-2.5 rounded-full bg-peach py-1 pr-[76px] pl-1 float-md desk:h-[60px] desk:gap-3 desk:py-1.5 desk:pr-[92px] desk:pl-1.5">
          <span
            className={cn(
              'relative grid size-[40px] shrink-0 place-items-center rounded-full bg-cloud float-sm desk:size-12',
              tone,
            )}
          >
            <FlowerIcon className="size-[18px] desk:size-[22px]" />
            {stemCount > 0 && (
              <span
                aria-hidden
                data-testid="stem-count-badge"
                className="absolute -top-1.5 -left-1.5 grid size-[22px] place-items-center rounded-full border-2 border-peach bg-olive text-xs font-medium text-cloud tabular-nums"
              >
                {stemCount}
              </span>
            )}
          </span>
          <span className={cn('text-sm font-medium desk:text-base', tone)}>{t('total')}</span>
          <span
            className={cn(
              'text-[22px] leading-[1.2] font-semibold tabular-nums desk:text-price',
              canOrder ? 'text-price' : 'text-muted',
            )}
          >
            {total}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            if (canOrder && !busy) onOrder();
          }}
          aria-disabled={!canOrder}
          aria-busy={busy || undefined}
          aria-label={t('orderLabel', { total: total.slice(1) })}
          aria-describedby={reasonId}
          className={cn(
            'absolute top-1/2 right-0 flex size-[76px] -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-full border-4 border-cloud bg-cloud-2 float-cart desk:size-24 desk:gap-1',
            tone,
            canOrder
              ? 'transition-[translate] hover:-translate-y-[calc(50%+1px)] active:-translate-y-[calc(50%-1px)]'
              : 'cursor-not-allowed',
          )}
        >
          <CartIcon className="size-[26px] desk:size-8" />
          <span className="text-xs leading-[1.5] font-medium desk:text-sm">{t('order')}</span>
        </button>
      </div>
      <p id={reasonId} className="text-xs text-muted">
        {canOrder ? t('excludesDelivery') : t('needStem')}
      </p>
    </div>
  );
}
