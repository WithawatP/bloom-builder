'use client';

import { useTranslations } from 'next-intl';
import { buttonClasses } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { isActivePath, routes } from '@/lib/routes';
import { useSession } from '@/lib/auth/use-session';
import { LanguageSwitcher } from './LanguageSwitcher';
import { NAV_ITEMS } from './nav-items';
import { useLogout } from './use-logout';

/** Phone menu: the header nav collapses into a bottom sheet. */
export function MobileNav({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('Nav');
  const tLang = useTranslations('Language');
  const pathname = usePathname();
  const { status, user } = useSession();
  const { logout, pending } = useLogout();

  return (
    <Modal open={open} onClose={onClose} title={t('menu')} size="sm">
      <nav aria-label={t('label')}>
        <ul className="flex flex-col gap-2">
          {NAV_ITEMS.map((item) => {
            const active = isActivePath(pathname, item.href);
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  onClick={onClose}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-12 items-center rounded-field px-4 text-base',
                    active ? 'bg-cloud-2 font-medium text-ink' : 'text-muted hover:text-ink',
                  )}
                >
                  {t(item.key)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-5">
        <span className="text-sm font-medium">{tLang('label')}</span>
        <LanguageSwitcher />
      </div>

      {status === 'authenticated' && (
        <div className="mt-5 flex flex-col gap-1 border-t border-line pt-5">
          <p className="px-4 pb-2 text-sm text-muted">{user?.name}</p>
          {(
            [
              ['profile', routes.profile],
              ['addresses', routes.addresses],
              ['orders', routes.orders],
            ] as const
          ).map(([key, href]) => (
            <Link
              key={key}
              href={href}
              onClick={onClose}
              className="flex min-h-12 items-center rounded-field px-4 text-base text-ink hover:bg-cloud-2"
            >
              {t(key)}
            </Link>
          ))}
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              onClose();
              void logout();
            }}
            className={buttonClasses({ variant: 'secondary', block: true, className: 'mt-3' })}
          >
            {t('logout')}
          </button>
        </div>
      )}

      {status === 'anonymous' && (
        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5">
          <Link href={routes.login} onClick={onClose} className={buttonClasses({ block: true })}>
            {t('login')}
          </Link>
          <Link
            href={routes.register}
            onClick={onClose}
            className={buttonClasses({ variant: 'secondary', block: true })}
          >
            {t('register')}
          </Link>
        </div>
      )}
    </Modal>
  );
}
