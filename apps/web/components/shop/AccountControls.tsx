'use client';

import {
  Bookmark,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  MapPin,
  Package,
  User,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { iconButtonClasses } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link, usePathname } from '@/i18n/navigation';
import { useSession } from '@/lib/auth/use-session';
import { cn } from '@/lib/cn';
import { isActivePath, routes } from '@/lib/routes';
import { useMediaQuery } from '@/lib/use-media-query';
import { useLogout } from './use-logout';

type AccountLinkKey = 'myOrders' | 'myPresets' | 'addresses' | 'profile' | 'admin';

const ACCOUNT_LINKS: readonly { key: AccountLinkKey; href: string; icon: LucideIcon }[] = [
  { key: 'myOrders', href: routes.orders, icon: Package },
  { key: 'myPresets', href: routes.presets, icon: Bookmark },
  { key: 'addresses', href: routes.addresses, icon: MapPin },
  { key: 'profile', href: routes.profile, icon: UserRound },
];
const ADMIN_LINK = { key: 'admin', href: routes.admin, icon: LayoutDashboard } as const;

/**
 * Header account button (every page, the builder too): a sign-in link, or the account menu —
 * my orders, my presets, addresses, profile, the back office for admins, sign out. A dropdown from
 * `md` (menu keyboard: ↑/↓, Home/End, Esc), a bottom sheet on phones (rows 48px tall).
 */
export function AccountControls({
  loginTextOnPhones = false,
}: {
  /** The builder (M5.1): guests see "Sign in" as a text button on phones too, not an icon. */
  loginTextOnPhones?: boolean;
} = {}) {
  const t = useTranslations('Nav');
  const { status, user } = useSession();
  const pathname = usePathname();

  if (status === 'loading') return <Skeleton className="size-11 rounded-full" />;

  if (status === 'anonymous') {
    const next = pathname === routes.home ? undefined : { next: pathname };
    const href = { pathname: routes.login, query: next };
    if (loginTextOnPhones) {
      return (
        <Link
          href={href}
          className={buttonClasses({
            variant: 'secondary',
            size: 'sm',
            className: 'max-md:px-3.5 whitespace-nowrap',
          })}
        >
          {t('login')}
        </Link>
      );
    }
    return (
      <>
        <Link
          href={href}
          aria-label={t('login')}
          className={iconButtonClasses({ className: 'md:hidden' })}
        >
          <User aria-hidden strokeWidth={1.8} className="size-5" />
        </Link>
        <Link
          href={href}
          className={buttonClasses({
            variant: 'secondary',
            size: 'sm',
            className: 'max-md:hidden',
          })}
        >
          {t('login')}
        </Link>
      </>
    );
  }

  return (
    <AccountMenu
      name={user?.name ?? ''}
      email={user?.email ?? ''}
      isAdmin={user?.role === 'admin'}
    />
  );
}

function AccountMenu({ name, email, isAdmin }: { name: string; email: string; isAdmin: boolean }) {
  const t = useTranslations('Nav');
  const pathname = usePathname();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const { logout, pending } = useLogout();
  const links = isAdmin ? [...ACCOUNT_LINKS, ADMIN_LINK] : ACCOUNT_LINKS;
  // Focus the first item when the dropdown was opened from the keyboard (Enter/Space/↓).
  const focusFirst = useRef(false);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open || phone) return;
    if (focusFirst.current) {
      menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      focusFirst.current = false;
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, phone]);

  // Menu keyboard: ↑/↓ move (wrapping), Home/End jump, Tab leaves (Esc: the document listener).
  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      go(at + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      go(at - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      go(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      go(items.length - 1);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  const signOut = () => {
    setOpen(false);
    void logout();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup={phone ? 'dialog' : 'menu'}
        aria-expanded={open}
        aria-controls={open && !phone ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (phone || open) return;
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            focusFirst.current = true;
            setOpen(true);
          }
        }}
        className={cn(
          'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-cloud text-sm font-medium text-ink float-sm md:px-4',
          'transition-[translate,box-shadow] hover:-translate-y-px hover:float-md active:translate-y-px active:shadow-lift',
          open && 'float-md',
        )}
      >
        <User aria-hidden strokeWidth={1.8} className="size-5" />
        <span className="max-md:sr-only">{t('account')}</span>
      </button>

      {open && !phone && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t('account')}
          onKeyDown={onMenuKeyDown}
          className="absolute top-full right-0 z-40 mt-2 flex w-64 flex-col rounded-card bg-cloud p-2 float-lg"
        >
          <div className="px-3 pt-2 pb-3" role="none">
            <p className="truncate font-medium text-ink">{name}</p>
            <p className="truncate text-xs text-muted">{email}</p>
          </div>
          <div className="flex flex-col border-t border-line pt-2" role="none">
            {links.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                role="menuitem"
                aria-current={isActivePath(pathname, item.href) ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-field px-3 text-sm text-ink hover:bg-cloud-2 focus-visible:bg-cloud-2 aria-[current=page]:font-medium"
              >
                <item.icon aria-hidden strokeWidth={1.8} className="size-[18px] text-muted" />
                {t(item.key)}
              </Link>
            ))}
          </div>
          <div className="mt-2 border-t border-line pt-2" role="none">
            <button
              type="button"
              role="menuitem"
              disabled={pending}
              onClick={signOut}
              className="flex min-h-11 w-full items-center gap-3 rounded-field px-3 text-sm text-muted hover:bg-cloud-2 hover:text-ink focus-visible:bg-cloud-2 disabled:opacity-50"
            >
              <LogOut aria-hidden strokeWidth={1.8} className="size-[18px]" />
              {t('logout')}
            </button>
          </div>
        </div>
      )}

      {phone && (
        <Modal
          open={open}
          onClose={() => close(true)}
          title={name || t('account')}
          description={email}
          size="sm"
        >
          <nav aria-label={t('account')}>
            <ul className="flex flex-col gap-1">
              {links.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    aria-current={isActivePath(pathname, item.href) ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    className="flex min-h-12 items-center gap-3 rounded-field px-4 text-base text-ink hover:bg-cloud-2 aria-[current=page]:bg-cloud-2 aria-[current=page]:font-medium"
                  >
                    <item.icon aria-hidden strokeWidth={1.8} className="size-5 text-muted" />
                    {t(item.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <button
            type="button"
            disabled={pending}
            onClick={signOut}
            className={buttonClasses({ variant: 'secondary', block: true, className: 'mt-4' })}
          >
            <LogOut aria-hidden strokeWidth={1.8} className="size-5" />
            {t('logout')}
          </button>
        </Modal>
      )}
    </div>
  );
}
