'use client';

import { Menu } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { BrandMark } from '@/components/ui/BrandMark';
import { chipClasses } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { useTabIndicator } from '@/components/ui/TabIndicator';
import { Link, usePathname } from '@/i18n/navigation';
import { isActivePath, routes } from '@/lib/routes';
import { AccountControls } from './AccountControls';
import { BackButton } from './BackButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { MobileNav } from './MobileNav';
import { NAV_ITEMS } from './nav-items';
import { SoundToggle } from './SoundToggle';

export function SiteHeader() {
  const t = useTranslations('Nav');
  const tBrand = useTranslations('Brand');
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [tabsRef, tabsState, tabsIndicator] = useTabIndicator<HTMLElement>(
    NAV_ITEMS.find((item) => isActivePath(pathname, item.href))?.key ?? null,
    'rounded-full bg-cloud float-md',
  );

  // The builder has its own compact header (components/builder/BuilderHeader.tsx).
  if (isActivePath(pathname, routes.builder)) return null;

  return (
    <header className="sticky top-0 z-30 bg-background">
      <a
        href="#main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-cloud focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        {t('skipToContent')}
      </a>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-1.5 px-4 md:h-[72px] md:gap-2 md:px-6 lg:px-11">
        {/* Phones: ← on every page but the home page. */}
        {pathname !== routes.home && <BackButton className="md:hidden" />}
        <Link
          href={routes.home}
          className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-full text-lg font-medium text-ink md:gap-2.5 md:pr-2 md:text-xl"
        >
          <BrandMark className="size-8 md:size-10" />
          <span className="truncate">{tBrand('name')}</span>
        </Link>

        <nav
          ref={tabsRef}
          data-tabs={tabsState}
          aria-label={t('label')}
          className="relative ml-auto hidden items-center gap-1 md:flex"
        >
          {tabsIndicator}
          {NAV_ITEMS.map((item) => {
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                data-tab={item.key}
                aria-current={active ? 'page' : undefined}
                className={chipClasses({ selected: active })}
              >
                {t(item.key)}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 md:ml-2 md:gap-2">
          {/* Wrapper: the switcher sets its own display, so hide it from outside. */}
          <div className="hidden md:block">
            <LanguageSwitcher />
          </div>
          <SoundToggle />
          <AccountControls />
          <IconButton
            className="md:hidden"
            aria-label={t('openMenu')}
            aria-expanded={menuOpen}
            icon={<Menu strokeWidth={1.8} className="size-5" />}
            onClick={() => setMenuOpen(true)}
          />
        </div>
      </div>

      <MobileNav open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  );
}
