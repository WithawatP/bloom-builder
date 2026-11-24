import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { InviteView } from '@/components/shop/auth/InviteView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/invite'>) {
  return pageMetadata(params, 'invite');
}

/** (M5.2) Email-link page; reads its query with useSearchParams, which needs Suspense. */
export default function Page({ params }: PageProps<'/[locale]/invite'>) {
  setRequestLocale(use(params).locale as Locale);
  return (
    <Suspense>
      <InviteView />
    </Suspense>
  );
}
