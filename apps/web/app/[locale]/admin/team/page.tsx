import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { TeamView } from '@/components/admin/team/TeamView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin/team'>) {
  return pageMetadata(params, 'adminTeam');
}

export default function Page({ params }: PageProps<'/[locale]/admin/team'>) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale);
  // Suspense: admin views read filters from the URL (useSearchParams).
  return (
    <Suspense>
      <TeamView />
    </Suspense>
  );
}
