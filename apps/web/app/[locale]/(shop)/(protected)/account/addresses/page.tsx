import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { AddressBook } from '@/components/shop/account/AddressBook';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/account/addresses'>) {
  return pageMetadata(params, 'addresses');
}

export default function AddressesPage({ params }: PageProps<'/[locale]/account/addresses'>) {
  setRequestLocale(use(params).locale as Locale);
  // Same container as the profile and preset pages (the account layout); two cards per row on desktop.
  return <AddressBook />;
}
