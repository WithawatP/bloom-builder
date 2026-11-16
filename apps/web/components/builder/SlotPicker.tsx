'use client';

// Keyboard / screen-reader access to the bouquet slots (docs/SPEC.md §6 "การจัดดอก"). One button
// per position of the current layout: Enter on a flower selects it, Enter on another flower swaps
// the two, Enter on an empty slot (leaves) moves the selected flower there. Delete removes and
// Ctrl+Z undoes (handled by BuilderView). Hidden until a button inside has focus, then shown as a
// pill bar over the bottom of the stage.
import type { CatalogFlower, Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { arrangeBouquet, type SlotIndex, type SmallPosition, type Spot } from '@/lib/builder/slots';
import { builderActions } from '@/stores/builder-actions';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';

type PositionKey = `large${SlotIndex}` | SmallPosition;

export function positionKey(spot: Spot): PositionKey {
  return spot.size === 'large' ? `large${spot.slot}` : spot.position;
}

/** Polite live region announcing the last swap / move (scene drags, taps and the picker). */
export function ArrangeAnnouncer({
  flowersById,
}: {
  flowersById: ReadonlyMap<string, CatalogFlower>;
}) {
  const t = useTranslations('Builder.slots');
  const locale = useLocale() as Locale;
  const event = useBuilderUiStore((s) => s.arrangeEvent);
  const stems = useBuilderStore((s) => s.stems);
  let message = '';
  if (event) {
    const nameOf = (stemId: string) => {
      const flowerId = stems.find((s) => s.id === stemId)?.flowerId;
      return (flowerId && flowersById.get(flowerId)?.name[locale]) ?? '';
    };
    if (event.kind === 'swap') {
      message = t('swapped', { a: nameOf(event.stemId), b: nameOf(event.otherStemId) });
    } else {
      const placement = arrangeBouquet(stems).placements.find((p) => p.stemId === event.stemId);
      if (placement) {
        message = t('moved', {
          name: nameOf(event.stemId),
          position: t(`position.${positionKey(placement.spot)}`),
        });
      }
    }
  }
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {message}
    </p>
  );
}

export function SlotPicker({
  flowersById,
  className,
}: {
  flowersById: ReadonlyMap<string, CatalogFlower>;
  className?: string;
}) {
  const t = useTranslations('Builder.slots');
  const locale = useLocale() as Locale;
  const stems = useBuilderStore((s) => s.stems);
  const selectedStemId = useBuilderUiStore((s) => s.selectedStemId);
  const arrangement = useMemo(() => arrangeBouquet(stems), [stems]);
  if (stems.length === 0) return null;

  const items = [
    ...arrangement.placements.map((p) => {
      const flowerId = stems.find((s) => s.id === p.stemId)?.flowerId;
      return {
        key: p.stemId,
        order: p.spot.size === 'large' ? p.spot.slot : arrangement.placements.indexOf(p),
        label: t('item', {
          position: t(`position.${positionKey(p.spot)}`),
          name: (flowerId && flowersById.get(flowerId)?.name[locale]) ?? '',
        }),
        pressed: p.stemId === selectedStemId,
        onPress: () => builderActions.tapStem(p.stemId),
      };
    }),
    ...arrangement.emptySlots.map((slot) => ({
      key: `slot-${slot}`,
      order: slot,
      label: t('item', { position: t(`position.large${slot}`), name: t('empty') }),
      pressed: false,
      onPress: () => builderActions.tapEmptySlot(slot),
    })),
  ].sort((a, b) => a.order - b.order);

  return (
    <div
      role="group"
      aria-label={t('label')}
      aria-describedby="builder-slots-hint"
      className={cn(
        'sr-only focus-within:not-sr-only focus-within:absolute focus-within:inset-x-3 focus-within:bottom-3 focus-within:z-20 focus-within:flex focus-within:flex-wrap focus-within:justify-center focus-within:gap-2 focus-within:rounded-card focus-within:bg-cloud focus-within:p-2 focus-within:float-md',
        className,
      )}
    >
      <p id="builder-slots-hint" className="sr-only">
        {t('hint')}
      </p>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={item.pressed}
          onClick={item.onPress}
          className={cn(
            'min-h-11 rounded-full px-3 text-sm text-ink',
            item.pressed ? 'bg-olive text-cloud' : 'bg-cloud-2',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
