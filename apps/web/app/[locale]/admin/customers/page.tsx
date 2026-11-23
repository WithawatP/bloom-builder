import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { CustomersList } from '@/components/admin/customers/CustomersList';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/customers'>) {
  return pageMetadata(params, 'adminCustomers');
}

export default function Page({ params }: PageProps<'/[locale]/admin/customers'>) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <CustomersList />
    </Suspense>
  );
}
