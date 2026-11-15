'use client';

import type { CatalogOption, Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { shade } from '@/components/ui/LowPolyFlower';
import { formatBaht } from '@/lib/money';
import { Tile } from './Tile';

/** Faceted paper cone in the option's colour (flat-shaded like the 3D scene). */
function PaperSwatch({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 60 60" aria-hidden className="size-full">
      <polygon points="30,54 10,14 30,20" fill={color} />
      <polygon points="30,54 30,20 50,14" fill={shade(color, 0.88)} />
      <polygon points="10,14 30,8 50,14 30,20" fill={shade(color, 1.12)} />
    </svg>
  );
}

/** Low-poly bow in the option's colour. */
function RibbonSwatch({ color }: { color: string }) {
  const dark = shade(color, 0.85);
  return (
    <svg viewBox="0 0 60 60" aria-hidden className="size-full">
      <polygon points="30,30 8,18 12,42" fill={color} />
      <polygon points="30,30 52,18 48,42" fill={dark} />
      <polygon points="28,32 20,54 26,52 31,34" fill={dark} />
      <polygon points="32,32 40,54 34,52 29,34" fill={color} />
      <polygon points="25,26 35,26 35,34 25,34" fill={shade(color, 0.75)} />
    </svg>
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
