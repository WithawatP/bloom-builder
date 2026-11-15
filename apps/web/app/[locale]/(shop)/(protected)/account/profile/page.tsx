import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { ChangePasswordForm } from '@/components/shop/account/ChangePasswordForm';
import { ProfileSection } from '@/components/shop/account/ProfileForm';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/account/profile'>) {
  return pageMetadata(params, 'profile');
}

export default function ProfilePage({ params }: PageProps<'/[locale]/account/profile'>) {
  setRequestLocale(use(params).locale as Locale);
  return (
    <div className="flex flex-col gap-5">
      <ProfileSection />
      <ChangePasswordForm />
    </div>
  );
}
