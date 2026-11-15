'use client';

import { LogOut, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { iconButtonClasses } from '@/components/ui/IconButton';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link, usePathname } from '@/i18n/navigation';
import { useSession } from '@/lib/auth/use-session';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';
import { useLogout } from './use-logout';

const ACCOUNT_LINKS = [
  { key: 'profile', href: routes.profile },
  { key: 'addresses', href: routes.addresses },
  { key: 'presets', href: routes.presets },
] as const;

/** Header account button: sign-in link, or a dropdown with account pages and sign out. */
export function AccountControls() {
  const t = useTranslations('Nav');
  const { status, user } = useSession();
  const pathname = usePathname();

  if (status === 'loading') return <Skeleton className="size-11 rounded-full" />;

  if (status === 'anonymous') {
    const next = pathname === routes.home ? undefined : { next: pathname };
    const href = { pathname: routes.login, query: next };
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

  return <AccountMenu name={user?.name ?? ''} email={user?.email ?? ''} />;
}

function AccountMenu({ name, email }: { name: string; email: string }) {
  const t = useTranslations('Nav');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const { logout, pending } = useLogout();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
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
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-cloud text-sm font-medium text-ink float-sm md:px-4',
          'transition-[translate,box-shadow] hover:-translate-y-px hover:float-md active:translate-y-px active:shadow-lift',
          open && 'float-md',
        )}
      >
        <User aria-hidden strokeWidth={1.8} className="size-5" />
        <span className="max-md:sr-only">{t('account')}</span>
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute top-full right-0 z-40 mt-2 w-[min(18rem,calc(100vw-32px))] rounded-card bg-cloud p-2 float-lg"
        >
          <div className="border-b border-line px-3 pt-2 pb-3">
            <p className="font-medium text-ink">{name}</p>
            <p className="text-xs break-all text-muted">{email}</p>
          </div>
          <ul className="flex flex-col py-2">
            {ACCOUNT_LINKS.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center rounded-field px-3 text-sm text-ink hover:bg-cloud-2"
                >
                  {t(item.key)}
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setOpen(false);
              void logout();
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-field border-t border-line px-3 text-sm text-muted hover:bg-cloud-2 hover:text-ink disabled:opacity-50"
          >
            <LogOut aria-hidden strokeWidth={1.8} className="size-4" />
            {t('logout')}
          </button>
        </div>
      )}
    </div>
  );
}
