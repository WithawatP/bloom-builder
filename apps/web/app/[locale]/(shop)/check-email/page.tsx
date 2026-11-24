import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { CheckEmail } from '@/components/shop/auth/CheckEmail';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/check-email'>) {
  return pageMetadata(params, 'checkEmail');
}

/** (M5.2) Email-link page; reads its query with useSearchParams, which needs Suspense. */
export default function Page({ params }: PageProps<'/[locale]/check-email'>) {
  setRequestLocale(use(params).locale as Locale);
  return (
    <Suspense>
      <CheckEmail />
    </Suspense>
  );
}
