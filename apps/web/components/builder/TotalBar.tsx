'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { formatBaht } from '@/lib/money';
import { motionMs } from '@/lib/motion/easing';
import { useAnimatedNumber } from '@/lib/motion/use-animated-number';
import { CartIcon, FlowerIcon } from './icons';

export interface TotalBarProps {
  stemCount: number;
  /** Preview total in satang (null while the bouquet is empty). */
  totalSatang: number | null;
  onOrder: () => void;
  /** Pressed while it cannot order (empty bouquet): phones say why in a toast (M4.4). */
  onUnavailable?: () => void;
  /** Taking the snapshot / leaving for checkout. */
  busy?: boolean;
  className?: string;
}

/**
 * DESIGN.md §6 Total bar — a game-shop capsule: peach pill with a flower chip (stem count badge),
 * "รวม ฿390", and a puffy round cart button overlapping its right end. 60px / 96px on desktop,
 * 50px / 76px on wide portrait screens, 44px / 56px on phones (M4.4, so the 3D scene gets the
 * height). "Delivery not included" is a small line under the bar at every size (M4.5), centred on
 * the cart button: the line is a box as wide as the button at the bar's right end, and the text
 * (nowrap) overflows it evenly on both sides, so a Thai or English note longer than the button
 * stays centred without widening the bar. The capsule keeps 16px between the price and the cart
 * button.
 * Unavailable (empty bouquet): the capsule and button stay solid, only their icons and text turn
 * `muted`; the button is `aria-disabled` (still focusable, so the reason is reachable). The reason
 * shows under the bar, except on phones, where it is read out only and a press shows it as a toast.
 */
export function TotalBar({
  stemCount,
  totalSatang,
  onOrder,
  onUnavailable,
  busy = false,
  className,
}: TotalBarProps) {
  const t = useTranslations('Builder');
  const total = formatBaht(totalSatang ?? 0);
  // The shown price glides to the new total (M5.4, `count` token); whole baht stay whole on the
  // way. Display only: the order and its aria-label use the real satang total.
  const target = totalSatang ?? 0;
  const shownTotal = formatBaht(
    useAnimatedNumber(target, { duration: motionMs('count'), step: target % 100 === 0 ? 100 : 1 }),
  );
  const canOrder = stemCount > 0 && totalSatang !== null;
  const reasonId = 'builder-total-note';
  const tone = canOrder ? 'text-ink' : 'text-muted';

  return (
    <div className={cn('flex flex-col items-center desk:items-end', className)}>
      <div className="relative inline-flex items-center pt-2.5 pb-1 pr-4 md:py-[13px] desk:py-[18px] desk:pr-5">
        {/* Right padding = the part of the cart button over the capsule (40 / 60 / 76px) + 16px. */}
        <div className="flex h-11 items-center gap-2 rounded-full bg-peach py-1 pr-14 pl-1 float-md md:h-[50px] md:gap-2.5 md:pr-[76px] desk:h-[60px] desk:gap-3 desk:py-1.5 desk:pr-[92px] desk:pl-1.5">
          <span
            className={cn(
              'relative grid size-9 shrink-0 place-items-center rounded-full bg-cloud float-sm md:size-[40px] desk:size-12',
              tone,
            )}
          >
            <FlowerIcon className="size-4 md:size-[18px] desk:size-[22px]" />
            {stemCount > 0 && (
              <span
                key={stemCount}
                aria-hidden
                data-testid="stem-count-badge"
                className="absolute -top-1.5 -left-1.5 grid size-5 animate-badge-pop place-items-center rounded-full border-2 border-peach bg-olive text-[11px] font-medium text-cloud tabular-nums md:size-[22px] md:text-xs"
              >
                {stemCount}
              </span>
            )}
          </span>
          <span className={cn('text-sm font-medium desk:text-base', tone)}>{t('total')}</span>
          <span
            className={cn(
              'text-xl leading-[1.2] font-semibold tabular-nums md:text-[22px] desk:text-price',
              canOrder ? 'text-price' : 'text-muted',
            )}
          >
            {shownTotal}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!canOrder) onUnavailable?.();
            else if (!busy) onOrder();
          }}
          aria-disabled={!canOrder}
          aria-busy={busy || undefined}
          aria-label={t('orderLabel', { total: total.slice(1) })}
          aria-describedby={reasonId}
          className={cn(
            'absolute top-1/2 right-0 flex size-14 -translate-y-1/2 flex-col items-center justify-center rounded-full border-[3px] border-cloud bg-cloud-2 float-cart md:size-[76px] md:gap-0.5 md:border-4 desk:size-24 desk:gap-1',
            tone,
            canOrder
              ? 'pressable hover:-translate-y-[calc(50%+1px)] active:-translate-y-[calc(50%-1px)]'
              : 'cursor-not-allowed',
          )}
        >
          <CartIcon className="size-5 md:size-[26px] desk:size-8" />
          <span className="text-[11px] leading-[1.4] font-medium md:text-xs md:leading-[1.5] desk:text-sm">
            {t('order')}
          </span>
        </button>
      </div>
      <p
        id={reasonId}
        className={cn(
          // As wide as the cart button (56 / 76 / 96px) and flush with the bar's right end, which is
          // the button's right edge: centring the text in it centres it on the button.
          'flex w-14 self-end text-[11px] leading-[1.4] text-muted md:w-[76px] md:text-xs md:leading-normal desk:w-24',
          // The empty-bouquet reason is a sentence several times the button's width: centred, it
          // would run past the page's right gutter, so it ends at the button's right edge instead
          // and overflows leftwards, under the capsule.
          canOrder ? 'justify-center' : 'justify-end',
          // Phones: "delivery not included" stays a small line under the bar (M4.5). The empty-bouquet
          // reason keeps the line's height (no jump on the first stem) but is invisible: it is still
          // the button's description, and a press shows it as a toast (M4.4).
          !canOrder && 'max-md:invisible',
        )}
      >
        <span className="shrink-0 whitespace-nowrap">
          {canOrder ? t('excludesDelivery') : t('needStem')}
        </span>
      </p>
    </div>
  );
}
