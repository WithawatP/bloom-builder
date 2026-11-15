import { seedPalette } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { PageShell } from '@/components/shop/PageShell';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Panel } from '@/components/ui/Panel';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@bloom-builder/shared';
import { pageMetadata } from '@/lib/metadata';
import { routes } from '@/lib/routes';

export function generateMetadata({ params }: PageProps<'/[locale]/builder'>) {
  return pageMetadata(params, 'builder');
}

// Placeholder until the 3D builder lands in M3.
export default function BuilderPage({ params }: PageProps<'/[locale]/builder'>) {
  setRequestLocale(use(params).locale as Locale);
  const t = useTranslations('Builder');
  return (
    <PageShell title={t('title')}>
      <Panel>
        <EmptyState
          message={t('comingSoon')}
          flowerColor={seedPalette.flowers.tulip}
          action={
            <Link href={routes.presets} className={buttonClasses({ variant: 'secondary' })}>
              {t('seePresets')}
            </Link>
          }
        />
      </Panel>
    </PageShell>
  );
}
