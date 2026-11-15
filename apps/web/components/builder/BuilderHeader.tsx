'use client';

import { useTranslations } from 'next-intl';
import { AccountControls } from '@/components/shop/AccountControls';
import { LanguageSwitcher } from '@/components/shop/LanguageSwitcher';
import { Link } from '@/i18n/navigation';
import { routes } from '@/lib/routes';
import { FlowerIcon } from './icons';

/**
 * The builder's own compact header (Figma builder frames): logo box + "ห้องจัดช่อ" on the left,
 * account on the right. It replaces the site header on /builder to leave room for the scene.
 */
export function BuilderHeader() {
  const t = useTranslations('Builder');
  const tNav = useTranslations('Nav');

  return (
    <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-2 md:px-6 lg:px-11 lg:pt-7 lg:pb-3 short:pt-2 short:pb-1">
      <a
        href="#builder-main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-cloud focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        {tNav('skipToContent')}
      </a>
      <div className="flex min-w-0 items-center gap-2.5 lg:gap-3">
        <Link
          href={routes.home}
          aria-label={t('home')}
          className="grid size-[38px] shrink-0 place-items-center rounded-[14px] bg-cloud text-ink float-sm transition-[translate,box-shadow] hover:-translate-y-px hover:float-md lg:size-11 lg:rounded-field"
        >
          <FlowerIcon className="size-[19px] lg:size-[22px]" />
        </Link>
        <h1 className="truncate text-xl font-medium text-ink lg:text-2xl">{t('title')}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2 lg:gap-3">
        <div className="hidden md:block">
          <LanguageSwitcher />
        </div>
        <AccountControls />
      </div>
    </header>
  );
}
