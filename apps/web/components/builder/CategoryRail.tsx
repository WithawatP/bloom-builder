'use client';

import { useTranslations } from 'next-intl';
import type { ComponentType, SVGProps } from 'react';
import { useSession } from '@/lib/auth/use-session';
import type { BuilderCategory } from '@/lib/builder/types';
import { cn } from '@/lib/cn';
import { useTabIndicator } from '@/components/ui/TabIndicator';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BookmarkIcon, FlowerIcon, PaperIcon, RibbonIcon } from './icons';

const CATEGORIES: { key: BuilderCategory; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { key: 'flowers', Icon: FlowerIcon },
  { key: 'papers', Icon: PaperIcon },
  { key: 'ribbons', Icon: RibbonIcon },
  { key: 'presets', Icon: BookmarkIcon },
];

/**
 * DESIGN.md §6 Category rail: vertical in the desktop layout, a row in the mobile layout: icons
 * with a small label on phones (40px bubbles, M4.4, so the scene gets the height), 60px bubbles
 * capped in width on wide portrait screens.
 * Selected = cloud bubble + shadow-md, ink label weight 500; others = no bubble, muted.
 */
export function CategoryRail({ className }: { className?: string }) {
  const t = useTranslations('Builder.categories');
  const category = useBuilderUiStore((s) => s.category);
  const setCategory = useBuilderUiStore((s) => s.setCategory);
  const openGuestGate = useBuilderUiStore((s) => s.openGuestGate);
  const { status } = useSession();
  const [tabsRef, tabsState, tabsIndicator] = useTabIndicator<HTMLUListElement>(
    category,
    'rounded-full bg-cloud float-md',
  );

  return (
    <nav aria-label={t('label')} className={className}>
      <ul
        ref={tabsRef}
        data-tabs={tabsState}
        className="relative flex justify-between gap-2 md:mx-auto md:max-w-lg desk:mx-0 desk:max-w-none desk:flex-col desk:justify-start desk:gap-6"
      >
        {/* Decorative: the bubble that slides to the chosen category (M5.4 polish). */}
        <li aria-hidden className="contents">
          {tabsIndicator}
        </li>
        {CATEGORIES.map(({ key, Icon }) => {
          const selected = key === category;
          return (
            <li key={key}>
              <button
                type="button"
                data-tab={key}
                aria-pressed={selected}
                onClick={() =>
                  // Presets belong to an account: a guest gets the sign-in sheet (M5.1).
                  key === 'presets' && status === 'anonymous'
                    ? openGuestGate('presets')
                    : setCategory(key)
                }
                className={cn(
                  'group relative flex min-w-14 flex-col items-center gap-0.5 rounded-card text-[11px] md:gap-2 md:text-[13px]',
                  selected ? 'font-medium text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {/* The bubble: a depth layer that fades (hover: cloud-2; chosen: cloud + md). */}
                <span
                  data-tab-surface
                  data-raised={selected || undefined}
                  className={cn(
                    'relative grid size-10 place-items-center rounded-full md:size-[60px]',
                    'pressable depth [--depth-inset:none] [--depth-rest:none] group-active:scale-(--press-scale)',
                    selected
                      ? '[--depth-raised:var(--shadow-md),var(--shadow-lift)] [--depth-raised-bg:var(--color-cloud)]'
                      : '[--depth-raised:none] [--depth-raised-bg:var(--color-cloud-2)] group-hover:after:opacity-100 group-active:translate-y-px',
                  )}
                >
                  <Icon className="size-[22px] md:size-[26px]" />
                </span>
                <span className="leading-[1.3] max-md:short:sr-only md:leading-[1.5]">
                  {t(key)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
