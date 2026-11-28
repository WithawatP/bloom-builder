'use client';

import type { Locale, PresetAvailability } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Chip } from '@/components/ui/Chip';
import { cn } from '@/lib/cn';
import { PRESET_BADGE_DOT, type PresetBadge, presetBadges } from './preset-badges';

/**
 * "Ready" / "4 stems discontinued" / "2 stems out of stock" / "Ribbon discontinued": a preset's
 * state as count badges that wrap onto more lines instead of widening the card. The flower or
 * option names are in the tooltip. Used by the customer's preset cards and the back office.
 */
export function PresetBadges({
  availability,
  className,
}: {
  availability: PresetAvailability;
  className?: string;
}) {
  const t = useTranslations('Presets');
  const locale = useLocale() as Locale;

  function label(badge: PresetBadge): string {
    switch (badge.kind) {
      case 'ok':
        return t('status.ok');
      case 'discontinued':
        return t('status.discontinued', { count: badge.count });
      case 'sold_out':
        return t('status.sold_out', { count: badge.count });
      case 'wrap':
        return t('status.wrap', { which: badge.which });
    }
  }

  return (
    <div className={cn('flex min-w-0 flex-wrap gap-1.5', className)}>
      {presetBadges(availability).map((badge) => (
        <Chip
          key={badge.kind}
          dot={PRESET_BADGE_DOT[badge.kind]}
          className="max-w-full"
          title={
            badge.kind === 'ok'
              ? undefined
              : badge.names
                  .map((n) =>
                    n ? n[locale] : t(badge.kind === 'wrap' ? 'unknownOption' : 'unknownFlower'),
                  )
                  .join(', ')
          }
        >
          <span className="min-w-0 break-words">{label(badge)}</span>
        </Chip>
      ))}
    </div>
  );
}
