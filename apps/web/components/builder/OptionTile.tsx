'use client';

import type { CatalogOption, Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { shade } from '@/components/ui/LowPolyFlower';
import { formatBaht } from '@/lib/money';
import { Tile } from './Tile';

type Facet = readonly [points: string, fill: string];

/**
 * Flat facets with a 1px `line` outline round the whole shape, so light colours (white, cream)
 * still stand apart from the cream card. The outline is a 2px stroke of the same facets drawn
 * behind them: the fills hide its inner half and every edge between facets.
 */
function FacetSwatch({ facets }: { facets: readonly Facet[] }) {
  return (
    <svg viewBox="0 0 60 60" aria-hidden className="size-full">
      <g className="fill-none stroke-line" strokeWidth={2} strokeLinejoin="round">
        {facets.map(([points]) => (
          <polygon key={points} points={points} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      {facets.map(([points, fill]) => (
        <polygon key={points} points={points} fill={fill} />
      ))}
    </svg>
  );
}

/** Faceted paper cone in the option's colour (flat-shaded like the 3D scene). */
function PaperSwatch({ color }: { color: string }) {
  return (
    <FacetSwatch
      facets={[
        ['30,54 10,14 30,20', color],
        ['30,54 30,20 50,14', shade(color, 0.88)],
        ['10,14 30,8 50,14 30,20', shade(color, 1.12)],
      ]}
    />
  );
}

/** Low-poly bow in the option's colour. */
function RibbonSwatch({ color }: { color: string }) {
  const dark = shade(color, 0.85);
  return (
    <FacetSwatch
      facets={[
        ['30,30 8,18 12,42', color],
        ['30,30 52,18 48,42', dark],
        ['28,32 20,54 26,52 31,34', dark],
        ['32,32 40,54 34,52 29,34', color],
        ['25,26 35,26 35,34 25,34', shade(color, 0.75)],
      ]}
    />
  );
}

export interface OptionTileProps {
  option: CatalogOption;
  kind: 'paper' | 'ribbon';
  selected: boolean;
  onSelect: (option: CatalogOption) => void;
}

/** One paper or ribbon. Single choice: a radio in the panel's radiogroup. */
export function OptionTile({ option, kind, selected, onSelect }: OptionTileProps) {
  const t = useTranslations('Builder.tile');
  const locale = useLocale() as Locale;
  const name = option.name[locale];
  const price = formatBaht(option.priceSatang);
  const Swatch = kind === 'paper' ? PaperSwatch : RibbonSwatch;
  return (
    <Tile
      state={selected ? 'active' : 'normal'}
      picture={<Swatch color={option.colorHex} />}
      name={name}
      detail={price}
      role="radio"
      aria-checked={selected}
      aria-label={`${name} ${price}${selected ? `, ${t('selected')}` : ''}`}
      onClick={() => onSelect(option)}
    />
  );
}
