import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { OptionsManager } from '@/components/admin/options/OptionsManager';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/options'>) {
  return pageMetadata(params, 'adminOptions');
}

export default function Page({ params }: PageProps<'/[locale]/admin/options'>) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <OptionsManager />
    </Suspense>
  );
}
