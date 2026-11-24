import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { BuilderView } from '@/components/builder/BuilderView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/builder'>) {
  return pageMetadata(params, 'builder');
}

/** 3D bouquet builder (docs/SPEC.md §6). Open to guests (M5.1); saving and ordering ask them to sign in. */
export default function BuilderPage({ params }: PageProps<'/[locale]/builder'>) {
  setRequestLocale(use(params).locale as Locale);
  return <BuilderView />;
}
