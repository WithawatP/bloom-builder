'use client';

import { MAX_PRESETS_PER_USER } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { PresetList } from '@/components/builder/presets/PresetList';
import { StartArrangingLink } from '@/components/shop/StartArrangingLink';
import { buttonClasses } from '@/components/ui/Button';
import { useRouter } from '@/i18n/navigation';
import { useCatalog } from '@/lib/queries/catalog';
import { usePresets } from '@/lib/queries/presets';
import { routes } from '@/lib/routes';
import { rehydrateBouquet } from '@/stores/builder-store';
import { SectionTitle } from '@/components/ui/Heading';

/**
 * The customer's presets on the account page: the same cards and actions as the builder's
 * Presets tab; "Open in the bouquet room" goes to /builder?preset=:id, which loads it there.
 */
export function AccountPresets() {
  const t = useTranslations('Presets');
  const router = useRouter();
  const catalog = useCatalog();
  const presets = usePresets();

  // "Overwrite with the current bouquet" uses the bouquet in progress, kept in sessionStorage.
  useEffect(() => {
    void rehydrateBouquet();
  }, []);

  return (
    <section aria-labelledby="presets-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionTitle id="presets-heading">{t('title')}</SectionTitle>
          {presets.data && presets.data.length > 0 && (
            <p className="text-xs text-muted">
              {t('count', { count: presets.data.length, max: MAX_PRESETS_PER_USER })}
            </p>
          )}
        </div>
        <StartArrangingLink
          href={routes.builder}
          className={buttonClasses({ variant: 'secondary', size: 'sm' })}
        >
          {t('startArranging')}
        </StartArrangingLink>
      </div>
      <PresetList
        catalog={catalog.data}
        variant="account"
        openLabel={t('openInBuilder')}
        onOpen={(preset) => router.push({ pathname: routes.builder, query: { preset: preset.id } })}
        onOrder={(preset) =>
          router.push({ pathname: routes.builder, query: { preset: preset.id, order: '1' } })
        }
      />
    </section>
  );
}
