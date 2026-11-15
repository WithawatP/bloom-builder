import type { Locale } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { PageShell } from '@/components/shop/PageShell';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Panel } from '@/components/ui/Panel';
import { Link } from '@/i18n/navigation';
import { pageMetadata } from '@/lib/metadata';
import { routes } from '@/lib/routes';

export function generateMetadata({ params }: PageProps<'/[locale]/orders'>) {
  return pageMetadata(params, 'orders');
}

// Placeholder until order history lands in M4.
export default function OrdersPage({ params }: PageProps<'/[locale]/orders'>) {
  setRequestLocale(use(params).locale as Locale);
  const t = useTranslations('Orders');
  return (
    <PageShell title={t('title')}>
      <Panel>
        <EmptyState
          message={t('empty')}
          action={
            <Link href={routes.builder} className={buttonClasses({ variant: 'secondary' })}>
              {t('startArranging')}
            </Link>
          }
        />
      </Panel>
    </PageShell>
  );
}
