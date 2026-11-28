import { BRAND_NAME } from '@bloom-builder/shared';
import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { CelebrationLayer } from '@/components/ui/CelebrationLayer';
import { ToastProvider } from '@/components/ui/Toast';
import { TouchPress } from '@/components/ui/TouchPress';
import { SESSION_HINT_SCRIPT } from '@/lib/auth/session-hint';
import { routing } from '@/i18n/routing';
import { fontVariables } from '../fonts';
import '../globals.css';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

async function resolveLocale(params: LayoutProps<'/[locale]'>['params']) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return locale;
}

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return {
    title: { default: t('title'), template: t('titleTemplate', { page: '%s' }) },
    description: t('description'),
    applicationName: BRAND_NAME,
    openGraph: {
      type: 'website',
      siteName: BRAND_NAME,
      title: t('title'),
      description: t('description'),
      locale: locale === 'th' ? 'th_TH' : 'en_US',
    },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const locale = await resolveLocale(params);
  setRequestLocale(locale);

  return (
    // suppressHydrationWarning: SESSION_HINT_SCRIPT may add data-session before React hydrates.
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col antialiased">
        <script dangerouslySetInnerHTML={{ __html: SESSION_HINT_SCRIPT }} />
        <TouchPress />
        <NextIntlClientProvider>
          <QueryProvider>
            <AuthProvider>
              <ToastProvider>{children}</ToastProvider>
            </AuthProvider>
          </QueryProvider>
        </NextIntlClientProvider>
        <CelebrationLayer />
      </body>
    </html>
  );
}
