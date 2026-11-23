import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { DeliveryZones } from '@/components/admin/delivery/DeliveryZones';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/delivery'>) {
  return pageMetadata(params, 'adminDelivery');
}

export default function Page({ params }: PageProps<'/[locale]/admin/delivery'>) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <DeliveryZones />
    </Suspense>
  );
}
