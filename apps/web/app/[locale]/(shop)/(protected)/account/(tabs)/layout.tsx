import type { Locale } from '@bloom-builder/shared';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AccountNav } from '@/components/shop/account/AccountNav';
import { PageTitle } from '@/components/ui/Heading';

// "My account" with its tabs: profile, addresses, presets, orders (M4.3). An order's own page
// (/account/orders/:id) is outside this group: it has its own layout.
export default async function AccountLayout({
  children,
  params,
}: LayoutProps<'/[locale]/account'>) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'Account' });
  return (
    // 720px column (DESIGN.md §9); wider from `lg` for the two-column profile and the preset grid.
    <div className="mx-auto w-full max-w-[720px] px-4 pt-4 pb-16 md:px-6 md:pt-8 lg:max-w-[1080px]">
      <PageTitle className="mb-4">{t('title')}</PageTitle>
      <AccountNav />
      {children}
    </div>
  );
}
