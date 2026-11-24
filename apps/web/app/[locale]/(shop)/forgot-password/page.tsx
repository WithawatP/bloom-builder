import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { ForgotPasswordForm } from '@/components/shop/auth/ForgotPasswordForm';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/forgot-password'>) {
  return pageMetadata(params, 'forgotPassword');
}

/** (M5.2) Email-link page; reads its query with useSearchParams, which needs Suspense. */
export default function Page({ params }: PageProps<'/[locale]/forgot-password'>) {
  setRequestLocale(use(params).locale as Locale);
  return (
    <Suspense>
      <ForgotPasswordForm />
    </Suspense>
  );
}
