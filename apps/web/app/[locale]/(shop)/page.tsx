import { DELIVERY_PROVINCES, MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { hasLocale, useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { use } from 'react';
import { BouquetIllustration } from '@/components/shop/BouquetIllustration';
import { buttonClasses } from '@/components/ui/Button';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { routes } from '@/lib/routes';

export default function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = use(params);
  // The layout already 404s unknown locales; this narrows the type.
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = useTranslations('Home');
  const tProvince = useTranslations('Province');
  const provinces = DELIVERY_PROVINCES.map((p) => tProvince(p));

  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-4 px-4 pt-2 pb-16 md:px-6 md:pt-8 lg:grid-cols-[1fr_1.1fr] lg:gap-12 lg:px-11 lg:pt-12">
      <div className="lg:order-2">
        <BouquetIllustration className="mx-auto w-full max-w-[260px] md:max-w-sm lg:max-w-lg" />
      </div>
      <div className="flex flex-col items-start gap-5 lg:order-1">
        <h1 className="text-[40px] leading-[1.3] font-medium text-ink md:text-5xl">{t('title')}</h1>
        <p className="max-w-md text-base text-muted md:text-lg">{t('lead')}</p>
        <Link href={routes.builder} className={buttonClasses({ className: 'px-8' })}>
          {t('cta')}
        </Link>
        <p className="text-sm text-muted">
          {t('note', {
            provinces: provinces.join(t('and')),
            max: MAX_STEMS_PER_BOUQUET,
          })}
        </p>
      </div>
    </section>
  );
}
