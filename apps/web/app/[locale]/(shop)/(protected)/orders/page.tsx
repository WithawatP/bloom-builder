import type { Locale } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { OrderList } from '@/components/shop/orders/OrderList';
import { PageShell } from '@/components/shop/PageShell';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/orders'>) {
  return pageMetadata(params, 'orders');
}

/** Order history: paid orders and later (pending reservations are not orders yet). */
export default function OrdersPage({ params }: PageProps<'/[locale]/orders'>) {
  setRequestLocale(use(params).locale as Locale);
  const t = useTranslations('Orders');
  return (
    <PageShell title={t('title')}>
      <OrderList />
    </PageShell>
  );
}
