import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { AccountPresets } from '@/components/shop/account/AccountPresets';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/account/presets'>) {
  return pageMetadata(params, 'presets');
}

/** /account/presets: the saved bouquets, managed as in the builder's Presets tab (SPEC §8). */
export default function PresetsPage({ params }: PageProps<'/[locale]/account/presets'>) {
  setRequestLocale(use(params).locale as Locale);
  return <AccountPresets />;
}
