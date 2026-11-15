'use client';

import { useTranslations } from 'next-intl';
import { buttonClasses } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { isActivePath, routes } from '@/lib/routes';
import { LanguageSwitcher } from './LanguageSwitcher';
import { NAV_ITEMS } from './nav-items';

/** Phone menu: the header nav collapses into a bottom sheet. */
export function MobileNav({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('Nav');
  const tLang = useTranslations('Language');
  const pathname = usePathname();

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
    </Modal>
  );
}
