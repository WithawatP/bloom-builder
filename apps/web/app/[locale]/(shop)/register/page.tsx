import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { Suspense, use } from 'react';
import { RegisterForm } from '@/components/shop/auth/RegisterForm';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/register'>) {
  return pageMetadata(params, 'register');
}

export default function RegisterPage({ params }: PageProps<'/[locale]/register'>) {
  setRequestLocale(use(params).locale as Locale);
  // The form reads ?next= with useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
