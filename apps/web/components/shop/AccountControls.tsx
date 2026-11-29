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
import { useRef, useState } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { Menu } from '@/components/ui/Menu';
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
 * my orders, my presets, addresses, profile, the back office for admins, sign out. The shared
 * dropdown Menu from `md` (keyboard: ↑/↓, Home/End, letters, Esc), a bottom sheet on phones (rows
 * 48px tall).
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

  if (status === 'loading') return <AccountPlaceholder loginTextOnPhones={loginTextOnPhones} />;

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

const accountTriggerClassName = cn(
  'relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-cloud text-sm font-medium text-ink md:px-4',
  'pressable depth hover:-translate-y-px active:translate-y-px aria-expanded:after:opacity-100',
);

/**
 * While the session loads: a skeleton exactly as wide as the button that will replace it, so the
 * header does not shift (#7) — the account button when this browser has signed in before
 * (`html[data-session]`, lib/auth/session-hint.ts), the sign-in button otherwise.
 */
function AccountPlaceholder({ loginTextOnPhones }: { loginTextOnPhones: boolean }) {
  const t = useTranslations('Nav');
  const login = buttonClasses({ variant: 'secondary', size: 'sm' });
  return (
    <span aria-hidden className="relative inline-flex">
      <span className="invisible inline-flex [html[data-session]_&]:hidden">
        {loginTextOnPhones ? (
          <span className={cn(login, 'whitespace-nowrap max-md:px-3.5')}>{t('login')}</span>
        ) : (
          <>
            <span className={iconButtonClasses({ className: 'md:hidden' })} />
            <span className={cn(login, 'max-md:hidden')}>{t('login')}</span>
          </>
        )}
      </span>
      <span className="invisible hidden [html[data-session]_&]:inline-flex">
        <span className={accountTriggerClassName}>
          <User aria-hidden strokeWidth={1.8} className="size-5" />
          <span className="max-md:hidden">{t('account')}</span>
        </span>
      </span>
      <Skeleton className="absolute inset-0 rounded-full" />
    </span>
  );
}

function AccountMenu({ name, email, isAdmin }: { name: string; email: string; isAdmin: boolean }) {
  const t = useTranslations('Nav');
  const pathname = usePathname();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { logout, pending } = useLogout();
  const links = isAdmin ? [...ACCOUNT_LINKS, ADMIN_LINK] : ACCOUNT_LINKS;

  const triggerContent = (
    <>
      <User aria-hidden strokeWidth={1.8} className="size-5" />
      <span className="max-md:sr-only">{t('account')}</span>
    </>
  );

  // From md: the shared dropdown menu (components/ui/Dropdown.tsx).
  if (!phone) {
    return (
      <Menu
        label={t('account')}
        trigger={triggerContent}
        triggerClassName={accountTriggerClassName}
        header={
          <>
            <p className="truncate font-medium text-ink">{name}</p>
            <p className="truncate text-xs text-muted">{email}</p>
          </>
        }
        items={[
          ...links.map((item, i) => ({
            key: item.key,
            label: t(item.key),
            href: item.href,
            current: isActivePath(pathname, item.href),
            separatorBefore: i === 0,
            icon: <item.icon aria-hidden strokeWidth={1.8} className="size-[18px] text-muted" />,
          })),
          {
            key: 'logout',
            label: t('logout'),
            tone: 'muted' as const,
            disabled: pending,
            separatorBefore: true,
            icon: <LogOut aria-hidden strokeWidth={1.8} className="size-[18px]" />,
            onSelect: () => void logout(),
          },
        ]}
      />
    );
  }

  // Phones: the same links in a bottom sheet (rows 48px tall).
  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={accountTriggerClassName}
      >
        {triggerContent}
      </button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          buttonRef.current?.focus();
        }}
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
          onClick={() => {
            setOpen(false);
            void logout();
          }}
          className={buttonClasses({ variant: 'secondary', block: true, className: 'mt-4' })}
        >
          <LogOut aria-hidden strokeWidth={1.8} className="size-5" />
          {t('logout')}
        </button>
      </Modal>
    </div>
  );
}
