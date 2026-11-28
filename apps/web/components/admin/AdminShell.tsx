'use client';

import {
  Bookmark,
  Flower2,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Scroll,
  ShieldCheck,
  Store,
  Truck,
  UserRound,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { BrandMark } from '@/components/ui/BrandMark';
import { LanguageSwitcher } from '@/components/shop/LanguageSwitcher';
import { RequireAuth } from '@/components/shop/RequireAuth';
import { useLogout } from '@/components/shop/use-logout';
import { buttonClasses } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import { useTabIndicator } from '@/components/ui/TabIndicator';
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
  { key: 'team', href: adminRoutes.team, icon: ShieldCheck },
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
  const [tabsRef, tabsState, tabsIndicator] = useTabIndicator<HTMLUListElement>(
    current,
    'rounded-full bg-cloud shadow-sm',
  );
  return (
    <ul ref={tabsRef} data-tabs={tabsState} className="relative flex flex-col gap-1">
      {/* Decorative: the pill that slides to the current section (M5.4 polish). */}
      <li aria-hidden className="contents">
        {tabsIndicator}
      </li>
      {NAV.map(({ key, href, icon: Icon }) => {
        const active = key === current;
        return (
          <li key={key}>
            <Link
              href={href}
              onClick={onNavigate}
              data-tab={key}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-h-11 items-center gap-3 rounded-full px-4 text-sm',
                // Admin is flat (DESIGN.md §9): sm, no lift; hover = a faint cloud fill.
                'pressable depth [--depth-inset:none] [--depth-rest:none]',
                active
                  ? 'font-medium text-ink [--depth-raised:var(--shadow-sm)] [--depth-raised-bg:var(--color-cloud)]'
                  : 'text-muted [--depth-raised:none] [--depth-raised-bg:rgb(253_250_245/0.7)] hover:text-ink',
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

/**
 * Icon rail (portrait iPad, M5.1): the same links as 48px icons; the name shows in a tooltip on
 * hover or keyboard focus and is the link's accessible name.
 */
function RailLinks() {
  const t = useTranslations('Admin.nav');
  const pathname = usePathname();
  const current = activeKey(pathname);
  const [tabsRef, tabsState, tabsIndicator] = useTabIndicator<HTMLUListElement>(
    current,
    'rounded-full bg-cloud shadow-sm',
  );
  return (
    <ul ref={tabsRef} data-tabs={tabsState} className="relative flex flex-col items-center gap-1.5">
      <li aria-hidden className="contents">
        {tabsIndicator}
      </li>
      {NAV.map(({ key, href, icon: Icon }) => {
        const active = key === current;
        return (
          <li key={key}>
            <RailTip label={t(key)}>
              <Link
                href={href}
                data-tab={key}
                aria-label={t(key)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex size-12 items-center justify-center rounded-full',
                  'pressable depth [--depth-inset:none] [--depth-rest:none]',
                  active
                    ? 'text-ink [--depth-raised:var(--shadow-sm)] [--depth-raised-bg:var(--color-cloud)]'
                    : 'text-muted [--depth-raised:none] [--depth-raised-bg:rgb(253_250_245/0.7)] hover:text-ink',
                )}
              >
                <Icon aria-hidden strokeWidth={1.8} className="size-5" />
              </Link>
            </RailTip>
          </li>
        );
      })}
    </ul>
  );
}

/** A label to the right of a rail icon, on hover or keyboard focus (visual only). */
function RailTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group/tip relative flex">
      {children}
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-full z-40 ml-2 -translate-y-1/2 rounded-field bg-ink px-2.5 py-1.5 text-xs whitespace-nowrap text-cloud opacity-0 transition-opacity group-hover/tip:opacity-100 group-has-focus-visible/tip:opacity-100"
      >
        {label}
      </span>
    </span>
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
 * The back office frame (docs/SPEC.md §8, DESIGN.md §9; tablets M5.1): a 240px cloud-2 sidebar on
 * desktop and landscape iPads (`desk:` = ≥ 1024px and landscape); an icon rail with tooltips on
 * portrait iPads (768–1023px, or portrait); on phones a top bar whose menu button opens the same
 * links in a bottom sheet. Signed out → login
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
  const [accountOpen, setAccountOpen] = useState(false);

  if (user?.role !== 'admin') return <NotAdmin />;

  return (
    // data-surface="admin": the same motion tokens, springs without overshoot (globals.css).
    <div data-surface="admin" className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <a
        href="#main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-cloud focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        {t('shell.skipToContent')}
      </a>

      {/* Desktop and landscape tablets (≥ 1024px wide and landscape): the full 240px sidebar. */}
      <div className="hidden w-60 shrink-0 bg-cloud-2 desk:block print:hidden">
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

      {/* Portrait tablets (and narrow windows ≥ 768px): an icon rail with tooltips. */}
      <div className="hidden w-[76px] shrink-0 bg-cloud-2 md:not-desk:block print:hidden">
        <aside className="sticky top-0 flex h-dvh flex-col items-center gap-5 overflow-visible py-5">
          <RailTip label={t('shell.title')}>
            <Link
              href={adminRoutes.dashboard}
              aria-label={t('shell.title')}
              className="flex size-12 items-center justify-center"
            >
              <BrandMark />
            </Link>
          </RailTip>
          <nav aria-label={t('shell.navLabel')} className="flex-1">
            <RailLinks />
          </nav>
          <div className="flex flex-col items-center gap-1.5">
            <RailTip label={t('shell.backToShop')}>
              <Link
                href={routes.home}
                aria-label={t('shell.backToShop')}
                className="flex size-12 items-center justify-center rounded-full text-muted hover:bg-cloud/70 hover:text-ink"
              >
                <Store aria-hidden strokeWidth={1.8} className="size-5" />
              </Link>
            </RailTip>
            <RailTip label={t('shell.account')}>
              <button
                type="button"
                aria-label={t('shell.account')}
                aria-haspopup="dialog"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen(true)}
                className="flex size-12 items-center justify-center rounded-full text-muted hover:bg-cloud/70 hover:text-ink"
              >
                <UserRound aria-hidden strokeWidth={1.8} className="size-5" />
              </button>
            </RailTip>
          </div>
        </aside>
      </div>
      <Modal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        title={t('shell.account')}
        size="sm"
      >
        <ShopAndAccount onNavigate={() => setAccountOpen(false)} />
      </Modal>

      {/* Phones: a top bar whose menu button opens the links in a bottom sheet. */}
      <header className="sticky top-0 z-30 flex h-16 items-center gap-2 bg-background px-4 md:hidden print:hidden">
        <IconButton
          aria-label={t('shell.openMenu')}
          aria-expanded={menuOpen}
          icon={<Menu strokeWidth={1.8} className="size-5" />}
          onClick={() => setMenuOpen(true)}
        />
        <Link href={adminRoutes.dashboard} className="flex min-h-11 items-center gap-2 px-1">
          <BrandMark className="size-8" />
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
        className="mx-auto w-full max-w-[1280px] min-w-0 flex-1 px-4 pt-2 pb-16 outline-none md:px-6 md:pt-6 desk:px-8 desk:pt-8 xl:px-11 print:max-w-none print:p-0"
      >
        {children}
      </main>
    </div>
  );
}
