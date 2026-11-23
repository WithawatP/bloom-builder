import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { OrderView } from '@/components/shop/orders/OrderView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/account/orders/[id]'>) {
  return pageMetadata(params, 'order');
}

/** /account/orders/:id (M4.3, moved from /orders/:id). One order: payment while it is pending, the success / expired result, then its details. */
export default function OrderPage({ params }: PageProps<'/[locale]/account/orders/[id]'>) {
  const { locale, id } = use(params);
  setRequestLocale(locale as Locale);
  return <OrderView id={id} />;
}
