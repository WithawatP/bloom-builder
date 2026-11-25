'use client';

import { LOCALES, type Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useTabIndicator } from '@/components/ui/TabIndicator';
import { cn } from '@/lib/cn';

/** Segmented th/en switch. Keeps the current page and query string. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations('Language');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [tabsRef, tabsState, tabsIndicator] = useTabIndicator<HTMLDivElement>(
    locale,
    'rounded-full bg-cloud float-sm',
  );

  function switchTo(next: Locale) {
    if (next === locale) return;
    // Read at click time: useSearchParams would force a Suspense boundary around the header.
    const query = Object.fromEntries(new URLSearchParams(window.location.search));
    startTransition(() => router.replace({ pathname, query }, { locale: next }));
  }

  return (
    <div
      ref={tabsRef}
      data-tabs={tabsState}
      role="group"
      aria-label={t('label')}
      aria-busy={isPending || undefined}
      className={cn('relative inline-flex rounded-full bg-cloud-2 p-1', className)}
    >
      {tabsIndicator}
      {LOCALES.map((option) => {
        const selected = option === locale;
        return (
          <button
            key={option}
            type="button"
            lang={option}
            data-tab={option}
            aria-pressed={selected}
            onClick={() => switchTo(option)}
            className={cn(
              'relative min-h-11 min-w-12 rounded-full px-3 text-sm pressable depth',
              // A cloud pill (sm: it sits in a cloud-2 tray) under the chosen language.
              '[--depth-inset:none] [--depth-rest:none] [--depth-raised-bg:var(--color-cloud)]',
              selected
                ? 'font-medium text-ink [--depth-raised:var(--shadow-sm),var(--shadow-lift)]'
                : 'text-muted [--depth-raised:none] [--depth-raised-bg:transparent] hover:text-ink',
            )}
          >
            {t(option)}
          </button>
        );
      })}
    </div>
  );
}
