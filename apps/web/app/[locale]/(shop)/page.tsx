import { hasLocale, useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { use } from 'react';
import { HealthStatus } from '@/components/shop/HealthStatus';
import { routing } from '@/i18n/routing';

export default function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = use(params);
  // The layout already 404s unknown locales; this narrows the type.
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = useTranslations('Home');

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-10 md:max-w-lg md:py-16">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold text-primary">{t('title')}</h1>
        <p className="text-sm text-neutral/70">{t('tagline')}</p>
      </header>
      <HealthStatus />
    </main>
  );
}
