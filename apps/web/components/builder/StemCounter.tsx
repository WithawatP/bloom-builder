'use client';

import { MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';

/**
 * DESIGN.md §6 Stem counter: six dots (filled = ink, empty = line) + "5 / 6 ก้าน". Shakes twice
 * when a stem is refused because the bouquet is full (no shake under reduced motion).
 */
export function StemCounter({ className }: { className?: string }) {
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
        'pointer-events-none inline-flex items-center gap-3 rounded-full bg-cloud py-2 pr-5 pl-4 text-sm font-medium text-ink float-sm',
        shakeNonce > 0 && 'animate-shake',
        className,
      )}
    >
      <span aria-hidden className="flex gap-[5px]">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={cn('size-2 rounded-full', i < count ? 'bg-ink' : 'bg-line')} />
        ))}
      </span>
      <span aria-hidden className="tabular-nums">
        {t('stemCounter', { count, max })}
      </span>
    </div>
  );
}
