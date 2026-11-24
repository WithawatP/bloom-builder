'use client';

import { useTranslations } from 'next-intl';
import type { ComponentType, SVGProps } from 'react';
import { useSession } from '@/lib/auth/use-session';
import type { BuilderCategory } from '@/lib/builder/types';
import { cn } from '@/lib/cn';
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

  return (
    <nav aria-label={t('label')} className={className}>
      <ul className="flex justify-between gap-2 md:mx-auto md:max-w-lg desk:mx-0 desk:max-w-none desk:flex-col desk:justify-start desk:gap-6">
        {CATEGORIES.map(({ key, Icon }) => {
          const selected = key === category;
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  // Presets belong to an account: a guest gets the sign-in sheet (M5.1).
                  key === 'presets' && status === 'anonymous'
                    ? openGuestGate('presets')
                    : setCategory(key)
                }
                className={cn(
                  'group flex min-w-14 flex-col items-center gap-0.5 rounded-card text-[11px] transition-colors md:gap-2 md:text-[13px]',
                  selected ? 'font-medium text-ink' : 'text-muted hover:text-ink',
                )}
              >
                <span
                  className={cn(
                    'grid size-10 place-items-center rounded-full transition-[box-shadow,background-color,translate,scale] group-active:scale-(--press-scale) md:size-[60px]',
                    selected
                      ? 'bg-cloud float-md'
                      : 'group-hover:bg-cloud-2 group-active:translate-y-px',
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
