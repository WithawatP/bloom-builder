import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { use } from 'react';
import { Hero } from '@/components/shop/home/Hero';
import { routing } from '@/i18n/routing';
import { randomHeroKey } from '@/lib/hero/bouquets';

// The hero bouquet a new visit starts with is picked here, at random, and the page is regenerated
// every few minutes so it changes (lib/hero/choice.ts keeps a visit on its bouquet).
export const revalidate = 300;

export default function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = use(params);
  // The layout already 404s unknown locales; this narrows the type.
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // A server component rendered once per regeneration, not a React render to keep pure.
  return <Hero initial={randomHeroKey()} />;
}
