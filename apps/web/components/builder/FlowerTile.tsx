'use client';

import type { CatalogFlower, Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import type { MouseEvent } from 'react';
import { tileStock } from '@/lib/builder/stock';
import { formatBaht } from '@/lib/money';
import { FlowerThumb } from './FlowerThumb';
import { Tile } from './Tile';

export interface FlowerTileProps {
  flower: CatalogFlower;
  /** Stems of this flower already in the bouquet. */
  inBouquet: number;
  onAdd: (flower: CatalogFlower, event: MouseEvent<HTMLButtonElement>) => void;
}

/**
 * A flower card: tap to add one more stem (repeats allowed, SPEC A1). States: normal, in the
 * bouquet (olive ring + ✓ / count), sold out (faded, "หมดชั่วคราว", disabled).
 */
export function FlowerTile({ flower, inBouquet, onAdd }: FlowerTileProps) {
  const t = useTranslations('Builder.tile');
  const locale = useLocale() as Locale;
  const name = flower.name[locale];
  const price = formatBaht(flower.pricePerStemSatang);
  const stock = tileStock(flower, inBouquet);

  const detail = stock.soldOut
    ? t('soldOut')
    : stock.showRemaining
      ? t('remaining', { count: flower.sellableStock })
      : price;
  const label = [
    t('add', { name, price }),
    stock.soldOut ? t('soldOut') : null,
    inBouquet > 0 ? t('inBouquet', { count: inBouquet }) : null,
    stock.showRemaining ? t('remaining', { count: flower.sellableStock }) : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Tile
      state={stock.soldOut ? 'disabled' : inBouquet > 0 ? 'active' : 'normal'}
      picture={<FlowerThumb flower={flower} className="size-full" />}
      name={name}
      detail={detail}
      detailTone={stock.soldOut ? 'danger' : stock.showRemaining ? 'muted' : 'ink'}
      count={inBouquet}
      aria-label={label}
      onClick={(event) => onAdd(flower, event)}
    />
  );
}
