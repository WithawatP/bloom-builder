import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { FlowersList } from '@/components/admin/flowers/FlowersList';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/flowers'>) {
  return pageMetadata(params, 'adminFlowers');
}

export default function Page({ params }: PageProps<'/[locale]/admin/flowers'>) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <FlowersList />
    </Suspense>
  );
}
