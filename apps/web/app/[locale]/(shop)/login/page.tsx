import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { LoginForm } from '@/components/shop/auth/LoginForm';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/login'>) {
  return pageMetadata(params, 'login');
}

export default function LoginPage({ params }: PageProps<'/[locale]/login'>) {
  setRequestLocale(use(params).locale as Locale);
  // The form reads ?next= with useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
