import type { Locale } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { CheckoutView } from '@/components/shop/checkout/CheckoutView';
import { PageShell } from '@/components/shop/PageShell';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/checkout'>) {
  return pageMetadata(params, 'checkout');
}

export default function CheckoutPage({ params }: PageProps<'/[locale]/checkout'>) {
  setRequestLocale(use(params).locale as Locale);
  const t = useTranslations('Checkout');
  return (
    <PageShell title={t('title')} wide compact>
      <CheckoutView />
    </PageShell>
  );
}
