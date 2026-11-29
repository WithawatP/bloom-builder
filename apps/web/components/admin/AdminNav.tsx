'use client';

import {
  Bookmark,
  Flower2,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Scroll,
  ShieldCheck,
  Store,
  Truck,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { LanguageSwitcher } from '@/components/shop/LanguageSwitcher';
import { useLogout } from '@/components/shop/use-logout';
import { buttonClasses } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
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

export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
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
                  : 'text-muted [--depth-raised:none] [--depth-raised-bg:color-mix(in_srgb,var(--color-cloud)_70%,transparent)] hover:text-ink',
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
export function RailLinks() {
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
                    : 'text-muted [--depth-raised:none] [--depth-raised-bg:color-mix(in_srgb,var(--color-cloud)_70%,transparent)] hover:text-ink',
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
export function RailTip({ label, children }: { label: string; children: ReactNode }) {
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

export function ShopAndAccount({ onNavigate }: { onNavigate?: () => void }) {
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
