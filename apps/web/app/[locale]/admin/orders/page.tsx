import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { OrdersList } from '@/components/admin/orders/OrdersList';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/orders'>) {
  return pageMetadata(params, 'adminOrders');
}

export default function Page({ params }: PageProps<'/[locale]/admin/orders'>) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <OrdersList />
    </Suspense>
  );
}
