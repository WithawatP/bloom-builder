'use client';

import { useTranslations } from 'next-intl';
import { chipClasses } from '@/components/ui/Chip';
import { useTabIndicator } from '@/components/ui/TabIndicator';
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
  const [tabsRef, tabsState, tabsIndicator] = useTabIndicator<HTMLUListElement>(
    ITEMS.find((item) => isActivePath(pathname, item.href))?.key ?? null,
    'rounded-full bg-cloud float-md',
  );
  return (
    <nav aria-label={t('navLabel')} className="-mx-4 mb-6 overflow-x-auto px-4 pb-2">
      <ul ref={tabsRef} data-tabs={tabsState} className="relative flex w-max gap-2">
        {/* Decorative: the sliding "you are here" pill (M5.4 polish). */}
        <li aria-hidden className="contents">
          {tabsIndicator}
        </li>
        {ITEMS.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                data-tab={item.key}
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
