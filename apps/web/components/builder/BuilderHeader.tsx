'use client';

import { useTranslations } from 'next-intl';
import { AccountControls } from '@/components/shop/AccountControls';
import { BackButton } from '@/components/shop/BackButton';
import { LanguageSwitcher } from '@/components/shop/LanguageSwitcher';
import { SoundToggle } from '@/components/shop/SoundToggle';
import { BrandMark } from '@/components/ui/BrandMark';
import { Link } from '@/i18n/navigation';
import { routes } from '@/lib/routes';
import { SavePresetControl } from './presets/SavePresetControl';

/**
 * The builder's own compact header (Figma builder frames): logo mark box + "ห้องจัดช่อ" on the left,
 * account on the right. It replaces the site header on /builder to leave room for the scene.
 */
export function BuilderHeader() {
  const t = useTranslations('Builder');
  const tNav = useTranslations('Nav');

  return (
    <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-2.5 pb-1 md:px-6 md:pt-3 md:pb-2 desk:px-11 desk:pt-7 desk:pb-3 short:pt-2 short:pb-1">
      <a
        href="#builder-main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-cloud focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        {tNav('skipToContent')}
      </a>
      <div className="flex min-w-0 items-center gap-2.5 desk:gap-3">
        {/* Mobile layout: ← home (the bouquet waits in sessionStorage); desktop: the logo box. */}
        <BackButton to={routes.home} className="desk:hidden" />
        <Link
          href={routes.home}
          aria-label={t('home')}
          className="hidden size-[38px] shrink-0 place-items-center relative rounded-[14px] bg-cloud text-ink depth pressable hover:-translate-y-px active:translate-y-px desk:grid desk:size-11 desk:rounded-field"
        >
          <BrandMark className="size-[26px] desk:size-8" />
        </Link>
        <h1 className="truncate text-xl font-medium text-ink desk:text-2xl">{t('title')}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2 desk:gap-3">
        <SavePresetControl />
        <div className="hidden md:block">
          <LanguageSwitcher />
        </div>
        <SoundToggle />
        <AccountControls loginTextOnPhones />
      </div>
    </header>
  );
}
