import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { OrderDetail } from '@/components/admin/orders/OrderDetail';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/orders/[id]'>) {
  return pageMetadata(params, 'adminOrder');
}

export default function Page({ params }: PageProps<'/[locale]/admin/orders/[id]'>) {
  const { locale, id } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <OrderDetail id={id} />
    </Suspense>
  );
}
