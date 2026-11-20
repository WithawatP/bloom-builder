import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { OrderView } from '@/components/shop/orders/OrderView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/orders/[id]'>) {
  return pageMetadata(params, 'order');
}

/** One order: payment while it is pending, the success / expired result, then its details. */
export default function OrderPage({ params }: PageProps<'/[locale]/orders/[id]'>) {
  const { locale, id } = use(params);
  setRequestLocale(locale as Locale);
  return <OrderView id={id} />;
}
