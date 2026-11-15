'use client';

import { LOCALES, type Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';

/** Segmented th/en switch. Keeps the current page and query string. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations('Language');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function switchTo(next: Locale) {
    if (next === locale) return;
    // Read at click time: useSearchParams would force a Suspense boundary around the header.
    const query = Object.fromEntries(new URLSearchParams(window.location.search));
    startTransition(() => router.replace({ pathname, query }, { locale: next }));
  }

  return (
    <div
      role="group"
      aria-label={t('label')}
      aria-busy={isPending || undefined}
      className={cn('inline-flex rounded-full bg-cloud-2 p-1', className)}
    >
      {LOCALES.map((option) => {
        const selected = option === locale;
        return (
          <button
            key={option}
            type="button"
            lang={option}
            aria-pressed={selected}
            onClick={() => switchTo(option)}
            className={cn(
              'min-h-11 min-w-12 rounded-full px-3 text-sm transition-[box-shadow,color,background-color]',
              selected ? 'bg-cloud font-medium text-ink float-sm' : 'text-muted hover:text-ink',
            )}
          >
            {t(option)}
          </button>
        );
      })}
    </div>
  );
}
