'use client';

import { MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { FlowerIcon } from './icons';

/**
 * DESIGN.md §6 Stem counter. Shakes twice when a stem is refused because the bouquet is full (no
 * shake under reduced motion).
 * - `dots` (desktop): six dots (filled = ink, empty = line) + "5 / 6 ก้าน", centred over the scene.
 * - `compact` (phones/tablets): a small vertical capsule, flower icon over "5/6", on the left of
 *   the scene in one row with the tool buttons on the right, so it never covers the bouquet.
 */
export function StemCounter({
  variant,
  className,
}: {
  variant: 'dots' | 'compact';
  className?: string;
}) {
  const t = useTranslations('Builder');
  const count = useBuilderStore((s) => s.stems.length);
  const shakeNonce = useBuilderUiStore((s) => s.shakeNonce);
  const max = MAX_STEMS_PER_BOUQUET;

  return (
    <div
      // Remount on every refused add so the shake animation restarts.
      key={shakeNonce}
      role="status"
      aria-label={t('stemCounterLabel', { count, max })}
      className={cn(
        'pointer-events-none inline-flex items-center rounded-full bg-cloud font-medium text-ink float-sm',
        variant === 'dots'
          ? 'gap-3 py-2 pr-5 pl-4 text-sm'
          : 'w-11 flex-col gap-1 pt-2.5 pb-2 text-xs',
        shakeNonce > 0 && 'animate-shake',
        className,
      )}
    >
      {variant === 'dots' ? (
        <>
          <span aria-hidden className="flex gap-[5px]" data-testid="stem-dots">
            {Array.from({ length: max }, (_, i) => (
              <span
                key={i}
                className={cn('size-2 rounded-full', i < count ? 'bg-ink' : 'bg-line')}
              />
            ))}
          </span>
          <span aria-hidden className="tabular-nums">
            {t('stemCounter', { count, max })}
          </span>
        </>
      ) : (
        <>
          <FlowerIcon aria-hidden className="size-5" />
          <span aria-hidden className="tabular-nums">
            {t('stemCounterShort', { count, max })}
          </span>
        </>
      )}
    </div>
  );
}
