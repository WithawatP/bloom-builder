'use client';

import type { CatalogFlower, Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import type { MouseEvent, PointerEvent } from 'react';
import { wantFlowerModel } from '@/lib/builder/model-prefetch';
import { tileStock } from '@/lib/builder/stock';
import { formatBaht } from '@/lib/money';
import { FlowerThumb } from './FlowerThumb';
import { Tile } from './Tile';

export interface FlowerTileProps {
  flower: CatalogFlower;
  /** Stems of this flower already in the bouquet. */
  inBouquet: number;
  onAdd: (flower: CatalogFlower, event: MouseEvent<HTMLButtonElement>) => void;
  /** Desktop: a press that may become a drag onto the bouquet (M4.3, components/builder/useCardDrag). */
  onPressStart?: (flower: CatalogFlower, event: PointerEvent<HTMLButtonElement>) => void;
  /** True when the click that just came ends a drag (not an "add"). */
  isDragClick?: () => boolean;
  /** Bump to shake this card (dropped on a full bouquet). */
  shakeNonce?: number;
}

/**
 * A flower card: tap to add one more stem (repeats allowed, SPEC A1); on desktop it can also be
 * dragged onto the bouquet (M4.3). States: normal, in the bouquet (olive ring + ✓ / count), sold out
 * (faded, "หมดชั่วคราว", disabled, cannot be dragged).
 */
export function FlowerTile({
  flower,
  inBouquet,
  onAdd,
  onPressStart,
  isDragClick,
  shakeNonce,
}: FlowerTileProps) {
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
      shakeNonce={shakeNonce}
      // A card in view: its flower's model loads in the background (scene/models/FlowerModelPrefetch).
      onFirstVisible={stock.soldOut ? undefined : () => wantFlowerModel(flower.modelKey)}
      aria-label={label}
      // Picking a flower chimes (BuilderView) instead of the button pop.
      data-sound="none"
      onPointerDown={onPressStart && ((event) => onPressStart(flower, event))}
      onClick={(event) => {
        if (isDragClick?.()) return;
        onAdd(flower, event);
      }}
    />
  );
}
