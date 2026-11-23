import { NavHistoryTracker } from '@/components/shop/BackButton';
import { SiteHeader } from '@/components/shop/SiteHeader';

export default function ShopLayout({ children }: LayoutProps<'/[locale]'>) {
  return (
    <>
      <NavHistoryTracker />
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
    </>
  );
}
