import type { Locale } from '@bloom-builder/shared';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AccountNav } from '@/components/shop/account/AccountNav';

export default async function AccountLayout({
  children,
  params,
}: LayoutProps<'/[locale]/account'>) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'Account' });
  return (
    <div className="mx-auto w-full max-w-[720px] px-4 pt-4 pb-16 md:px-6 md:pt-8">
      <h1 className="mb-4 text-xl font-medium text-ink md:text-2xl">{t('title')}</h1>
      <AccountNav />
      {children}
    </div>
  );
}
