import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { VerifyEmailView } from '@/components/shop/auth/VerifyEmailView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/verify-email'>) {
  return pageMetadata(params, 'verifyEmail');
}

/** (M5.2) Email-link page; reads its query with useSearchParams, which needs Suspense. */
export default function Page({ params }: PageProps<'/[locale]/verify-email'>) {
  setRequestLocale(use(params).locale as Locale);
  return (
    <Suspense>
      <VerifyEmailView />
    </Suspense>
  );
}
