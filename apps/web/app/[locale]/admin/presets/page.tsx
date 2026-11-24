import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { PresetsList } from '@/components/admin/presets/PresetsList';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/presets'>) {
  return pageMetadata(params, 'adminPresets');
}

export default function Page({ params }: PageProps<'/[locale]/admin/presets'>) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <PresetsList />
    </Suspense>
  );
}
