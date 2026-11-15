import { MAX_PRESETS_PER_USER, seedPalette, type Locale } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Panel } from '@/components/ui/Panel';
import { Link } from '@/i18n/navigation';
import { pageMetadata } from '@/lib/metadata';
import { routes } from '@/lib/routes';

export function generateMetadata({ params }: PageProps<'/[locale]/account/presets'>) {
  return pageMetadata(params, 'presets');
}

// Placeholder until presets land in M3.
export default function PresetsPage({ params }: PageProps<'/[locale]/account/presets'>) {
  setRequestLocale(use(params).locale as Locale);
  const t = useTranslations('Presets');
  return (
    <Panel aria-label={t('title')}>
      <EmptyState
        message={t('empty', { max: MAX_PRESETS_PER_USER })}
        flowerColor={seedPalette.flowers.hydrangea}
        action={
          <Link href={routes.builder} className={buttonClasses({ variant: 'secondary' })}>
            {t('startArranging')}
          </Link>
        }
      />
    </Panel>
  );
}
