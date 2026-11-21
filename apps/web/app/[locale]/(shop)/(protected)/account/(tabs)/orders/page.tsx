import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { OrderList } from '@/components/shop/orders/OrderList';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/account/orders'>) {
  return pageMetadata(params, 'orders');
}

/**
 * /account/orders (M4.3, moved from /orders): order history in "my account" — paid orders and
 * later (pending reservations are not orders yet), sorted by `?sort=`.
 */
export default function OrdersPage({ params }: PageProps<'/[locale]/account/orders'>) {
  setRequestLocale(use(params).locale as Locale);
  // OrderList reads ?sort= (useSearchParams): the static page renders without it.
  return (
    <Suspense>
      <OrderList />
    </Suspense>
  );
}
