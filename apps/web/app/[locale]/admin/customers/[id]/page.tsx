import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { CustomerDetail } from '@/components/admin/customers/CustomerDetail';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/customers/[id]'>) {
  return pageMetadata(params, 'adminCustomer');
}

export default function Page({ params }: PageProps<'/[locale]/admin/customers/[id]'>) {
  const { locale, id } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <CustomerDetail id={id} />
    </Suspense>
  );
}
