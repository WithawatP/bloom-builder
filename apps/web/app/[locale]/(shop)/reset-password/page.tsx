import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { ResetPasswordForm } from '@/components/shop/auth/ResetPasswordForm';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/reset-password'>) {
  return pageMetadata(params, 'resetPassword');
}

/** (M5.2) Email-link page; reads its query with useSearchParams, which needs Suspense. */
export default function Page({ params }: PageProps<'/[locale]/reset-password'>) {
  setRequestLocale(use(params).locale as Locale);
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
