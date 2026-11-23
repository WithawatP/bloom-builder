'use client';

import { useTranslations } from 'next-intl';
import { chipClasses } from '@/components/ui/Chip';
import { Link, usePathname } from '@/i18n/navigation';
import { isActivePath, routes } from '@/lib/routes';

const ITEMS = [
  { key: 'profile', href: routes.profile },
  { key: 'addresses', href: routes.addresses },
  { key: 'presets', href: routes.presets },
  { key: 'orders', href: routes.orders },
] as const;

/** Account section tabs; scrolls sideways on narrow phones instead of truncating. */
export function AccountNav() {
  const t = useTranslations('Account');
  const pathname = usePathname();
  return (
    <nav aria-label={t('navLabel')} className="-mx-4 mb-6 overflow-x-auto px-4 pb-2">
      <ul className="flex w-max gap-2">
        {ITEMS.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={chipClasses({ selected: active, className: 'whitespace-nowrap' })}
              >
                {t(`nav.${item.key}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
