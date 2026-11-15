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
  className?: string;
}

/**
 * DESIGN.md §6 Total bar — a game-shop capsule: peach pill with a flower chip (stem count badge),
 * "รวม ฿390", and a puffy round cart button overlapping its right end. 60px / 96px on desktop,
 * 50px / 76px below `lg`. Disabled (faded, reason below) while the bouquet is empty.
 */
export function TotalBar({ stemCount, totalSatang, onOrder, className }: TotalBarProps) {
  const t = useTranslations('Builder');
  const total = formatBaht(totalSatang ?? 0);
  const canOrder = stemCount > 0 && totalSatang !== null;
  const reasonId = 'builder-total-note';

  return (
    <div className={cn('flex flex-col items-center lg:items-end', className)}>
      <div className="relative inline-flex items-center py-[13px] pr-4 lg:py-[18px] lg:pr-5">
        <div className="flex h-[50px] items-center gap-2.5 rounded-full bg-peach py-1 pr-[60px] pl-1 float-md lg:h-[60px] lg:gap-3 lg:py-1.5 lg:pr-[76px] lg:pl-1.5">
          <span className="relative grid size-[40px] shrink-0 place-items-center rounded-full bg-cloud text-ink float-sm lg:size-12">
            <FlowerIcon className="size-[18px] lg:size-[22px]" />
            <span
              aria-hidden
              className="absolute -top-1.5 -left-1.5 grid size-[22px] place-items-center rounded-full border-2 border-peach bg-olive text-xs font-medium text-cloud tabular-nums"
            >
              {stemCount}
            </span>
          </span>
          <span className="text-sm font-medium text-ink lg:text-base">{t('total')}</span>
          <span className="text-[22px] leading-[1.2] font-semibold text-price tabular-nums lg:text-price">
            {total}
          </span>
        </div>
        <button
          type="button"
          onClick={onOrder}
          disabled={!canOrder}
          aria-label={t('orderLabel', { total: total.slice(1) })}
          aria-describedby={reasonId}
          className={cn(
            'absolute top-1/2 right-0 flex size-[76px] -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-full border-4 border-cloud bg-cloud-2 text-ink float-cart lg:size-24 lg:gap-1',
            'transition-[translate,opacity] not-disabled:hover:-translate-y-[calc(50%+1px)] not-disabled:active:-translate-y-[calc(50%-1px)]',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
        >
          <CartIcon className="size-[26px] lg:size-8" />
          <span className="text-xs leading-[1.5] font-medium lg:text-sm">{t('order')}</span>
        </button>
      </div>
      <p id={reasonId} className="text-xs text-muted">
        {canOrder ? t('excludesDelivery') : t('needStem')}
      </p>
    </div>
  );
}
