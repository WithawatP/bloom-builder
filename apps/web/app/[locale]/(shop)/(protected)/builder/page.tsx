import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { BuilderView } from '@/components/builder/BuilderView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/builder'>) {
  return pageMetadata(params, 'builder');
}

/** 3D bouquet builder (docs/SPEC.md §6). Signed-in customers only (the (protected) layout). */
export default function BuilderPage({ params }: PageProps<'/[locale]/builder'>) {
  setRequestLocale(use(params).locale as Locale);
  return <BuilderView />;
}
