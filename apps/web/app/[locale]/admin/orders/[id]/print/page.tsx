import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { PrintSheet } from '@/components/admin/orders/PrintSheet';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/orders/[id]/print'>) {
  return pageMetadata(params, 'adminPrint');
}

export default function Page({ params }: PageProps<'/[locale]/admin/orders/[id]/print'>) {
  const { locale, id } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <PrintSheet id={id} />
    </Suspense>
  );
}
