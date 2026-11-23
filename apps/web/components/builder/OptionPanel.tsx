'use client';

import {
  type CatalogFlower,
  type CatalogOption,
  type CatalogResponse,
  MAX_PRESETS_PER_USER,
  type Preset,
} from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { Link } from '@/i18n/navigation';
import type { BuilderCategory } from '@/lib/builder/types';
import { cn } from '@/lib/cn';
import { usePresets } from '@/lib/queries/presets';
import { routes } from '@/lib/routes';
import { FlowerTile } from './FlowerTile';
import { MoreHint, useMoreToTheRight } from './MoreHint';
import { OptionTile } from './OptionTile';
import { PresetList } from './presets/PresetList';

export interface OptionPanelProps {
  category: BuilderCategory;
  catalog: CatalogResponse;
  /** Stems per flower id currently in the bouquet. */
  stemCounts: ReadonlyMap<string, number>;
  paperId: string | null;
  ribbonId: string | null;
  onAddFlower: (flower: CatalogFlower, event: MouseEvent<HTMLButtonElement>) => void;
  /** Desktop drag onto the bouquet (M4.3): press start, "was that click a drag", card to shake. */
  flowerDrag?: {
    onPressStart: (flower: CatalogFlower, event: PointerEvent<HTMLButtonElement>) => void;
    isDragClick: () => boolean;
    shake: { flowerId: string; nonce: number } | null;
  };
  onSelectPaper: (option: CatalogOption) => void;
  onSelectRibbon: (option: CatalogOption) => void;
  /** Load a saved bouquet (asks first when the bouquet is not empty). */
  onOpenPreset: (preset: Preset) => void;
  /** Load a saved bouquet and go straight to checkout. */
  onOrderPreset: (preset: Preset) => void;
}

/**
 * The list for the open category (DESIGN.md §6 panel): one scrolling row of tiles in the mobile
 * layout (bigger cards on wide portrait screens, content width capped so it does not spread out),
 * a 4-column grid of flexible cards on desktop.
 */
export function OptionPanel({
  category,
  catalog,
  stemCounts,
  paperId,
  ribbonId,
  onAddFlower,
  flowerDrag,
  onSelectPaper,
  onSelectRibbon,
  onOpenPreset,
  onOrderPreset,
}: OptionPanelProps) {
  const t = useTranslations('Builder');
  const tPresets = useTranslations('Presets');
  const presets = usePresets();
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
                onPressStart={flowerDrag?.onPressStart}
                isDragClick={flowerDrag?.isDragClick}
                shakeNonce={
                  flowerDrag?.shake?.flowerId === flower.id ? flowerDrag.shake.nonce : undefined
                }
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
      caption = presets.data
        ? tPresets('count', { count: presets.data.length, max: MAX_PRESETS_PER_USER })
        : null;
      body = (
        <div className="flex flex-col gap-3">
          <PresetList
            catalog={catalog}
            onOpen={onOpenPreset}
            openLabel={tPresets('open')}
            onOrder={onOrderPreset}
            variant="builder"
          />
          {/* Phones reach the account page from the account button; the sheet stays short. */}
          <div className="hidden desk:block">
            <Link href={routes.presets} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
              {t('seePresets')}
            </Link>
          </div>
        </div>
      );
      break;
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3.5 short:gap-2 md:mx-auto md:w-full md:max-w-[56rem] desk:max-w-none desk:gap-5"
    >
      {/* Phones: the open tab already names the list, so the heading row is for screen readers
          only and the cards sit right under the sheet edge (M4.4). */}
      <div className="flex items-baseline justify-between gap-3 max-md:sr-only">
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
  const [row, more] = useMoreToTheRight<HTMLDivElement>();
  return (
    // The negative margins sit on the wrapper, so the "more" hint is at the row's visible edge.
    <div className="relative -mx-[18px] md:-mx-6 desk:mx-0">
      <div
        ref={row}
        role={role ?? 'group'}
        aria-labelledby={labelledBy}
        className={cn(
          // Mobile layout: one row that scrolls sideways (SPEC §6 carousel); room for the ✓ badge.
          'flex snap-x snap-mandatory scroll-px-[18px] gap-2.5 overflow-x-auto px-[18px] pt-2 pb-1 [scrollbar-width:none] md:scroll-px-6 md:gap-4 md:px-6 md:pt-2.5',
          // Desktop: 4 flexible columns filling the panel (narrower cards on small laptops), gap
          // 16 / 18 (DESIGN.md §6).
          'desk:grid desk:grid-cols-[repeat(4,minmax(0,1fr))] desk:gap-x-4 desk:gap-y-[18px] desk:overflow-visible desk:px-0 desk:pt-0',
        )}
      >
        {children}
      </div>
      <MoreHint show={more} />
    </div>
  );
}
