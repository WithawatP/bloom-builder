import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import type en from '@/messages/en.json';

export type PageTitleKey = keyof (typeof en)['PageTitles'];

/** `generateMetadata` body for a page whose title lives under `PageTitles.<key>`. */
export async function pageMetadata(
  params: Promise<{ locale: string }>,
  key: PageTitleKey,
): Promise<Metadata> {
  const { locale: requested } = await params;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: 'PageTitles' });
  return { title: t(key) };
}
