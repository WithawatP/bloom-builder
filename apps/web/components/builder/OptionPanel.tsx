'use client';

import {
  type CatalogFlower,
  type CatalogOption,
  type CatalogResponse,
  seedPalette,
} from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import type { MouseEvent, ReactNode } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { LowPolyFlower } from '@/components/ui/LowPolyFlower';
import { Link } from '@/i18n/navigation';
import type { BuilderCategory } from '@/lib/builder/types';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';
import { FlowerTile } from './FlowerTile';
import { OptionTile } from './OptionTile';

export interface OptionPanelProps {
  category: BuilderCategory;
  catalog: CatalogResponse;
  /** Stems per flower id currently in the bouquet. */
  stemCounts: ReadonlyMap<string, number>;
  paperId: string | null;
  ribbonId: string | null;
  onAddFlower: (flower: CatalogFlower, event: MouseEvent<HTMLButtonElement>) => void;
  onSelectPaper: (option: CatalogOption) => void;
  onSelectRibbon: (option: CatalogOption) => void;
}

/**
 * The list for the open category (DESIGN.md §6 panel): one scrolling row of tiles on phones, a
 * 4-column grid of flexible cards on tablets and desktop (every card on one screen, never
 * overlapping).
 */
export function OptionPanel({
  category,
  catalog,
  stemCounts,
  paperId,
  ribbonId,
  onAddFlower,
  onSelectPaper,
  onSelectRibbon,
}: OptionPanelProps) {
  const t = useTranslations('Builder');
  const headingId = 'builder-panel-heading';

  let caption: string | null = null;
  let body: ReactNode;
  switch (category) {
    case 'flowers':
      caption = t('panel.perStem');
      body =
        catalog.flowers.length === 0 ? (
          <p className="py-6 text-sm text-muted">{t('emptyCatalog')}</p>
        ) : (
          <TileList labelledBy={headingId}>
            {catalog.flowers.map((flower) => (
              <FlowerTile
                key={flower.id}
                flower={flower}
                inBouquet={stemCounts.get(flower.id) ?? 0}
                onAdd={onAddFlower}
              />
            ))}
          </TileList>
        );
      break;
    case 'papers':
    case 'ribbons': {
      const kind = category === 'papers' ? 'paper' : 'ribbon';
      const options = category === 'papers' ? catalog.papers : catalog.ribbons;
      const selectedId = category === 'papers' ? paperId : ribbonId;
      const onSelect = category === 'papers' ? onSelectPaper : onSelectRibbon;
      caption = t('panel.pickOne');
      body = (
        <TileList labelledBy={headingId} role="radiogroup">
          {options.map((option) => (
            <OptionTile
              key={option.id}
              option={option}
              kind={kind}
              selected={option.id === selectedId}
              onSelect={onSelect}
            />
          ))}
        </TileList>
      );
      break;
    }
    case 'presets':
      // Saving presets comes in a later milestone; keep this short so the scene keeps its room.
      body = (
        <div className="flex flex-col items-center gap-3 pb-2 text-center desk:py-6">
          <LowPolyFlower color={seedPalette.flowers.hydrangea} className="size-14 desk:size-24" />
          <p className="text-sm text-ink">{t('presetsSoon')}</p>
          <Link
            href={routes.presets}
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            {t('seePresets')}
          </Link>
        </div>
      );
      break;
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3.5 short:gap-2 desk:gap-5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="text-h2-sm font-medium text-ink desk:text-xl">
          {t(`panel.${category}`)}
        </h2>
        {caption && <p className="text-xs text-muted">{caption}</p>}
      </div>
      {body}
    </section>
  );
}

function TileList({
  children,
  labelledBy,
  role,
}: {
  children: ReactNode;
  labelledBy: string;
  role?: 'radiogroup';
}) {
  return (
    <div
      role={role ?? 'group'}
      aria-labelledby={labelledBy}
      className={cn(
        // Phones: one row that scrolls sideways (SPEC §6 carousel); room for the ✓ badge.
        '-mx-[18px] flex snap-x snap-mandatory scroll-px-[18px] gap-2.5 overflow-x-auto px-[18px] pt-2.5 pb-1 [scrollbar-width:none]',
        // Tablets: 4 flexible columns up to 112px (two rows for the 8-flower catalogue, so the
        // scene keeps its room), spread across the panel, no sideways scroll.
        'md:mx-0 md:grid md:grid-cols-[repeat(4,minmax(0,7rem))] md:justify-between md:gap-x-4 md:gap-y-[18px] md:overflow-visible md:px-0',
        // Large portrait tablets (iPad Pro): bigger cards up to 144px.
        'lg:grid-cols-[repeat(4,minmax(0,9rem))]',
        // Desktop: 4 columns filling the panel (narrower cards on small laptops), gap 16 / 18
        // (DESIGN.md §6).
        'desk:grid-cols-[repeat(4,minmax(0,1fr))] desk:justify-normal desk:pt-0',
      )}
    >
      {children}
    </div>
  );
}
