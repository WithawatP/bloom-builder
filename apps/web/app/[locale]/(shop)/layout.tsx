import { NavHistoryTracker } from '@/components/shop/BackButton';
import { SiteHeader } from '@/components/shop/SiteHeader';
import { SoundEffects } from '@/components/shop/SoundEffects';

export default function ShopLayout({ children }: LayoutProps<'/[locale]'>) {
  return (
    <>
      <NavHistoryTracker />
      <SoundEffects />
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
    </>
  );
}
