'use client';

import type { Locale, PresetAvailability } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Chip } from '@/components/ui/Chip';

/** "Ready" / "Sold out: Lily" / "Discontinued: Olive ribbon" — the state a customer would see. */
export function PresetStatus({ availability }: { availability: PresetAvailability }) {
  const t = useTranslations('Admin.presets');
  const locale = useLocale() as Locale;
  const named = (n: { th: string; en: string } | null) => (n ? n[locale] : t('unknownItem'));
  if (availability.status === 'ok') return <Chip dot="olive">{t('status.ok')}</Chip>;
  if (availability.status === 'sold_out') {
    return (
      <Chip dot="danger">
        {t('status.sold_out', {
          names: availability.soldOutFlowers.map((f) => named(f.name)).join(', '),
        })}
      </Chip>
    );
  }
  const gone = [availability.paper, availability.ribbon].filter((o) => o !== null);
  return (
    <Chip dot="salmon">
      {t('status.discontinued', { names: gone.map((o) => named(o.name)).join(', ') })}
    </Chip>
  );
}
