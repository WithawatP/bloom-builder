'use client';

import {
  Bookmark,
  Flower2,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Scroll,
  Store,
  Truck,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { BrandMark } from '@/components/shop/BrandMark';
import { LanguageSwitcher } from '@/components/shop/LanguageSwitcher';
import { RequireAuth } from '@/components/shop/RequireAuth';
import { useLogout } from '@/components/shop/use-logout';
import { buttonClasses } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import { Link, usePathname } from '@/i18n/navigation';
import { useSession } from '@/lib/auth/use-session';
import { cn } from '@/lib/cn';
import { adminRoutes, isActivePath, routes } from '@/lib/routes';

const NAV = [
  { key: 'dashboard', href: adminRoutes.dashboard, icon: LayoutDashboard },
  { key: 'orders', href: adminRoutes.orders, icon: ReceiptText },
  { key: 'flowers', href: adminRoutes.flowers, icon: Flower2 },
  { key: 'options', href: adminRoutes.options, icon: Scroll },
  { key: 'customers', href: adminRoutes.customers, icon: Users },
  { key: 'presets', href: adminRoutes.presets, icon: Bookmark },
  { key: 'delivery', href: adminRoutes.delivery, icon: Truck },
] as const;

type NavKey = (typeof NAV)[number]['key'];

function activeKey(pathname: string): NavKey {
  // The dashboard is /admin itself; every other section owns its sub-pages.
  const found = NAV.find((n) => n.href !== adminRoutes.dashboard && isActivePath(pathname, n.href));
  return found?.key ?? 'dashboard';
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('Admin.nav');
  const pathname = usePathname();
  const current = activeKey(pathname);
  return (
    <ul className="flex flex-col gap-1">
      {NAV.map(({ key, href, icon: Icon }) => {
        const active = key === current;
        return (
          <li key={key}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-full px-4 text-sm transition-[background-color,color,box-shadow]',
                active
                  ? 'bg-cloud font-medium text-ink shadow-sm'
                  : 'text-muted hover:bg-cloud/70 hover:text-ink',
              )}
            >
              <Icon aria-hidden strokeWidth={1.8} className="size-5 shrink-0" />
              {t(key)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ShopAndAccount({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('Admin.shell');
  const { user } = useSession();
  const { logout, pending } = useLogout();
  return (
    <div className="flex flex-col gap-3">
      <Link
        href={routes.home}
        onClick={onNavigate}
        className={buttonClasses({ variant: 'secondary', size: 'sm', block: true })}
      >
        <Store aria-hidden strokeWidth={1.8} className="size-4" />
        {t('backToShop')}
      </Link>
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{user?.name}</p>
          <p className="truncate text-xs text-muted">{user?.email}</p>
        </div>
        <IconButton
          variant="ghost"
          aria-label={t('logout')}
          disabled={pending}
          onClick={() => void logout()}
          icon={<LogOut strokeWidth={1.8} className="size-5" />}
        />
      </div>
      <LanguageSwitcher />
    </div>
  );
}

/** Signed in but not an admin: a plain explanation, no back-office data. */
function NotAdmin() {
  const t = useTranslations('Admin.shell');
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-16 text-center"
    >
      <h1 className="text-xl font-medium">{t('forbiddenTitle')}</h1>
      <p className="text-muted">{t('forbiddenBody')}</p>
      <Link
        href={routes.home}
        className={buttonClasses({ variant: 'secondary', className: 'mx-auto' })}
      >
        {t('backToShop')}
      </Link>
    </main>
  );
}

/**
 * The back office frame (docs/SPEC.md §8, DESIGN.md §9): a 240px cloud-2 sidebar on desktop; on
 * phones a top bar whose menu button opens the same links in a bottom sheet. Signed out → login
 * (RequireAuth); signed in without the admin role → a short explanation. The api checks the role
 * on every /admin/* request anyway.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <AdminFrame>{children}</AdminFrame>
    </RequireAuth>
  );
}

function AdminFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('Admin');
  const { user } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  if (user?.role !== 'admin') return <NotAdmin />;

  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:flex-row">
      <a
        href="#main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-cloud focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        {t('shell.skipToContent')}
      </a>

      {/* Desktop sidebar */}
      <div className="hidden w-60 shrink-0 bg-cloud-2 lg:block print:hidden">
        <aside className="sticky top-0 flex h-dvh flex-col gap-6 overflow-y-auto px-4 py-6">
          <Link href={adminRoutes.dashboard} className="flex min-h-11 items-center gap-3 px-1">
            <BrandMark />
            <span className="flex flex-col leading-tight">
              <span className="text-base font-medium text-ink">{t('shell.title')}</span>
              <span className="text-xs text-muted">{t('shell.subtitle')}</span>
            </span>
          </Link>
          <nav aria-label={t('shell.navLabel')} className="flex-1">
            <NavLinks />
          </nav>
          <ShopAndAccount />
        </aside>
      </div>

      {/* Phone / tablet top bar */}
      <header className="sticky top-0 z-30 flex h-16 items-center gap-2 bg-background px-4 md:px-6 lg:hidden print:hidden">
        <IconButton
          aria-label={t('shell.openMenu')}
          aria-expanded={menuOpen}
          icon={<Menu strokeWidth={1.8} className="size-5" />}
          onClick={() => setMenuOpen(true)}
        />
        <Link href={adminRoutes.dashboard} className="flex min-h-11 items-center gap-2 px-1">
          <span className="text-base font-medium">{t('shell.title')}</span>
        </Link>
        <Link
          href={routes.home}
          aria-label={t('shell.backToShop')}
          className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm text-muted hover:text-ink"
        >
          <Store aria-hidden strokeWidth={1.8} className="size-5" />
          <span className="hidden sm:inline">{t('shell.backToShop')}</span>
        </Link>
      </header>
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={t('shell.menuTitle')}>
        <nav aria-label={t('shell.navLabel')} className="flex flex-col gap-6">
          <NavLinks onNavigate={() => setMenuOpen(false)} />
          <ShopAndAccount onNavigate={() => setMenuOpen(false)} />
        </nav>
      </Modal>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1280px] min-w-0 flex-1 px-4 pt-2 pb-16 outline-none md:px-6 lg:px-8 lg:pt-8 xl:px-11 print:max-w-none print:p-0"
      >
        {children}
      </main>
    </div>
  );
}
