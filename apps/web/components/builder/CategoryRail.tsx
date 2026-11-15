'use client';

import { useTranslations } from 'next-intl';
import type { ComponentType, SVGProps } from 'react';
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
 * DESIGN.md §6 Category rail: vertical with 60px bubbles from tablet up, a 48px row on phones.
 * Selected = cloud bubble + shadow-md, ink label weight 500; others = no bubble, muted.
 */
export function CategoryRail({ className }: { className?: string }) {
  const t = useTranslations('Builder.categories');
  const category = useBuilderUiStore((s) => s.category);
  const setCategory = useBuilderUiStore((s) => s.setCategory);

  return (
    <nav aria-label={t('label')} className={className}>
      <ul className="flex justify-between gap-2 md:flex-col md:justify-start md:gap-6">
        {CATEGORIES.map(({ key, Icon }) => {
          const selected = key === category;
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => setCategory(key)}
                className={cn(
                  'group flex min-w-14 flex-col items-center gap-2 rounded-card text-[13px] transition-colors',
                  selected ? 'font-medium text-ink' : 'text-muted hover:text-ink',
                )}
              >
                <span
                  className={cn(
                    'grid size-12 place-items-center rounded-full transition-[box-shadow,background-color,translate] md:size-[60px]',
                    selected
                      ? 'bg-cloud float-md'
                      : 'group-hover:bg-cloud-2 group-active:translate-y-px',
                  )}
                >
                  <Icon className="size-6 md:size-[26px]" />
                </span>
                <span className="leading-[1.5] max-md:short:sr-only">{t(key)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
