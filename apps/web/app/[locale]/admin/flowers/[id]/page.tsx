import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { FlowerDetail } from '@/components/admin/flowers/FlowerDetail';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/flowers/[id]'>) {
  return pageMetadata(params, 'adminFlower');
}

export default function Page({ params }: PageProps<'/[locale]/admin/flowers/[id]'>) {
  const { locale, id } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <FlowerDetail id={id} />
    </Suspense>
  );
}
