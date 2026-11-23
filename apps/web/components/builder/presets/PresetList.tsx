'use client';

import {
  type CatalogFlower,
  type CatalogResponse,
  type Locale,
  type LocalizedText,
  MAX_PRESETS_PER_USER,
  type Preset,
  type SlotIndex,
  sceneColors,
  seedPalette,
} from '@bloom-builder/shared';
import { Pencil, Save, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip, type ChipDot } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { FlowerHead } from '@/components/ui/LowPolyFlower';
import { Menu } from '@/components/ui/Menu';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { useErrorText } from '@/lib/errors';
import { relativeTime } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useDeletePreset, usePresets, useUpdatePreset } from '@/lib/queries/presets';
import { useBuilderStore } from '@/stores/builder-store';
import { CartIcon } from '../icons';
import { MoreHint, useMoreToTheRight } from '../MoreHint';
import { PresetNameModal } from './PresetNameModal';

/** Where each slot's head sits in the card's small 2-3-1 picture (viewBox 0 0 64 56). */
const PREVIEW_AT: Record<SlotIndex, [number, number]> = {
  0: [22, 14],
  1: [42, 14],
  2: [13, 29],
  3: [32, 28],
  4: [51, 29],
  5: [32, 43],
};

function PresetPreview({
  preset,
  flowers,
  compact,
}: {
  preset: Preset;
  flowers: ReadonlyMap<string, CatalogFlower>;
  compact: boolean;
}) {
  const soldOut = new Set(preset.availability.soldOutFlowers.map((f) => f.flowerId));
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 56"
      className={cn(
        'shrink-0 rounded-field bg-cloud-2',
        // As tall as the three lines beside it (24 + 28 + 16 px + gaps).
        compact ? 'size-[76px]' : 'size-[76px] md:size-20',
      )}
    >
      {[...preset.stems]
        .sort((a, b) => a.slot - b.slot)
        .map((stem) => {
          const [cx, cy] = PREVIEW_AT[stem.slot];
          const color = soldOut.has(stem.flowerId)
            ? sceneColors.soldOut
            : (flowers.get(stem.flowerId)?.colorHex ?? sceneColors.soldOut);
          return <FlowerHead key={stem.slot} cx={cx} cy={cy} r={9} color={color} />;
        })}
    </svg>
  );
}

export interface PresetListProps {
  /** For flower colours and loading; the list still shows without it. */
  catalog: CatalogResponse | undefined;
  /** What "Open" does: load into the builder, or go to the builder with the preset. */
  onOpen: (preset: Preset) => void;
  openLabel: string;
  /**
   * "Order this bouquet" (M4): load it into the builder and go straight to checkout. Disabled
   * when no stem of the preset can be added today.
   */
  onOrder?: (preset: Preset) => void;
  /** builder: compact cards, a sideways row in the mobile layout; account: a full list. */
  variant: 'builder' | 'account';
}

/**
 * The customer's presets (SPEC §6): name, stems, today's price and state per card, Open, and a
 * menu to rename, overwrite with the bouquet in progress, or delete (each confirmed).
 */
export function PresetList({ catalog, onOpen, openLabel, onOrder, variant }: PresetListProps) {
  const t = useTranslations('Presets');
  const tCommon = useTranslations('Common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const errorText = useErrorText();
  const presets = usePresets();
  const [row, more] = useMoreToTheRight<HTMLUListElement>();
  const update = useUpdatePreset();
  const remove = useDeletePreset();
  const [renaming, setRenaming] = useState<Preset | null>(null);
  const [overwriting, setOverwriting] = useState<Preset | null>(null);
  const [deleting, setDeleting] = useState<Preset | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);

  const flowers = new Map((catalog?.flowers ?? []).map((f) => [f.id, f]));
  const list = presets.data ?? [];
  const name = (text: LocalizedText | null, unknown: string) => text?.[locale] ?? unknown;

  async function rename(preset: Preset, next: string) {
    setRenameError(null);
    try {
      await update.mutateAsync({ id: preset.id, body: { name: next } });
      setRenaming(null);
      toast(t('renamed', { name: next }), { tone: 'success' });
    } catch (error) {
      setRenameError(errorText(error));
    }
  }

  async function overwrite(preset: Preset) {
    const { stems, paperId, ribbonId } = useBuilderStore.getState();
    if (stems.length === 0 || !paperId || !ribbonId) {
      toast(t('overwriteEmpty'), { tone: 'error' });
      setOverwriting(null);
      return;
    }
    try {
      await update.mutateAsync({
        id: preset.id,
        body: {
          stems: stems.map((s) => ({ flowerId: s.flowerId, slot: s.slot })),
          paperId,
          ribbonId,
        },
      });
      toast(t('overwritten', { name: preset.name }), { tone: 'success' });
    } catch (error) {
      toast(errorText(error), { tone: 'error' });
    }
    setOverwriting(null);
  }

  async function confirmDelete(preset: Preset) {
    try {
      await remove.mutateAsync(preset.id);
      toast(t('deleted', { name: preset.name }), { tone: 'success' });
    } catch (error) {
      toast(errorText(error), { tone: 'error' });
    }
    setDeleting(null);
  }

  if (presets.isPending) {
    return (
      <div role="status" className="flex gap-3 desk:flex-col">
        <span className="sr-only">{tCommon('loading')}</span>
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-24 w-60 shrink-0 rounded-card desk:w-full" />
        ))}
      </div>
    );
  }
  if (presets.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <FormAlert message={t('loadError')} className="w-full" />
        <Button variant="secondary" size="sm" onClick={() => void presets.refetch()}>
          {tCommon('retry')}
        </Button>
      </div>
    );
  }
  if (list.length === 0) {
    return (
      <EmptyState
        message={t('empty', { max: MAX_PRESETS_PER_USER })}
        flowerColor={seedPalette.flowers.hydrangea}
      />
    );
  }

  return (
    <>
      <div className="relative">
        <ul
          ref={row}
          aria-label={t('title')}
          className={cn(
            variant === 'builder'
              ? // Mobile layout: one sideways row like the other tabs; desktop: a column.
                '-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pt-1 pb-3 desk:mx-0 desk:flex-col desk:overflow-visible desk:px-0 desk:pb-1'
              : 'grid gap-4 md:grid-cols-2',
          )}
        >
          {list.map((preset) => {
            const { availability } = preset;
            const statusDot: ChipDot =
              availability.status === 'ok'
                ? 'olive'
                : availability.status === 'sold_out'
                  ? 'danger'
                  : 'salmon';
            const statusText =
              availability.status === 'ok'
                ? t('status.ok')
                : availability.status === 'sold_out'
                  ? t('status.sold_out', {
                      names: availability.soldOutFlowers
                        .map((f) => name(f.name, t('unknownFlower')))
                        .join(', '),
                    })
                  : t('status.discontinued', {
                      names: [availability.paper, availability.ribbon]
                        .filter((o) => o !== null)
                        .map((o) => name(o.name, t('unknownOption')))
                        .join(', '),
                    });
            const compact = variant === 'builder';
            const saved = relativeTime(preset.updatedAt);
            const actions = (
              <div className={cn('flex gap-2', !compact && 'mt-auto')}>
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  disabled={!catalog && compact}
                  onClick={() => onOpen(preset)}
                >
                  {openLabel}
                </Button>
                {onOrder && (
                  // The card's main action (M4.2): ink fill; "open" stays secondary.
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    icon={<CartIcon className="size-4" />}
                    disabled={(!catalog && compact) || availability.priceSatang === null}
                    aria-label={t('orderThisLabel', { name: preset.name })}
                    onClick={() => onOrder(preset)}
                  >
                    {t('orderThis')}
                  </Button>
                )}
              </div>
            );
            return (
              <li
                key={preset.id}
                className={cn(variant === 'builder' && 'w-[19rem] shrink-0 snap-start desk:w-auto')}
              >
                <article
                  aria-label={preset.name}
                  className={cn(
                    'flex h-full flex-col gap-3 rounded-card bg-cloud float-sm',
                    compact ? 'p-3' : 'p-3.5 md:p-4',
                  )}
                >
                  <div className="flex items-center gap-3">
                    <PresetPreview preset={preset} flowers={flowers} compact={compact} />
                    {/* Three lines beside the picture: name + menu · price + state · stems + saved. */}
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <h3 className="min-w-0 flex-1 truncate text-base leading-6 font-medium text-ink">
                          {preset.name}
                        </h3>
                        <Menu
                          label={t('more', { name: preset.name })}
                          className="-my-2.5 -mr-2 shrink-0"
                          items={[
                            {
                              key: 'rename',
                              label: t('rename'),
                              icon: <Pencil strokeWidth={1.8} className="size-4" />,
                              onSelect: () => {
                                setRenameError(null);
                                setRenaming(preset);
                              },
                            },
                            {
                              key: 'overwrite',
                              label: t('overwrite'),
                              icon: <Save strokeWidth={1.8} className="size-4" />,
                              onSelect: () => setOverwriting(preset),
                            },
                            {
                              key: 'delete',
                              label: t('delete'),
                              tone: 'danger',
                              icon: <Trash2 strokeWidth={1.8} className="size-4" />,
                              onSelect: () => setDeleting(preset),
                            },
                          ]}
                        />
                      </div>
                      <div className="flex min-h-7 items-center justify-between gap-2">
                        {availability.priceSatang === null ? (
                          <p className="text-sm text-muted">{t('priceUnknown')}</p>
                        ) : (
                          <p className="flex shrink-0 items-baseline gap-1.5">
                            <span className="text-xs text-muted">{t('priceToday')}</span>
                            <span className="text-lg leading-7 font-semibold text-price tabular-nums">
                              {formatBaht(availability.priceSatang)}
                            </span>
                          </p>
                        )}
                        <Chip dot={statusDot} className="min-w-0" title={statusText}>
                          <span className="truncate">{statusText}</span>
                        </Chip>
                      </div>
                      <p className="truncate text-xs text-muted tabular-nums">
                        {t('stems', { count: preset.stems.length })} ·{' '}
                        {t(`savedAgo.${saved.unit}`, { n: saved.n })}
                      </p>
                    </div>
                  </div>
                  {actions}
                </article>
              </li>
            );
          })}
        </ul>
        {variant === 'builder' && <MoreHint show={more} />}
      </div>

      <PresetNameModal
        open={renaming !== null}
        title={renaming ? t('renameTitle', { name: renaming.name }) : ''}
        initialName={renaming?.name ?? ''}
        submitLabel={tCommon('save')}
        pending={update.isPending}
        error={renameError}
        onSubmit={(next) => renaming && void rename(renaming, next)}
        onClose={() => setRenaming(null)}
      />
      <ConfirmModal
        open={overwriting !== null}
        title={overwriting ? t('overwriteTitle', { name: overwriting.name }) : ''}
        body={t('overwriteBody')}
        confirmLabel={t('overwriteConfirm')}
        pending={update.isPending}
        onConfirm={() => overwriting && void overwrite(overwriting)}
        onClose={() => setOverwriting(null)}
      />
      <ConfirmModal
        open={deleting !== null}
        title={deleting ? t('deleteTitle', { name: deleting.name }) : ''}
        body={t('deleteBody')}
        confirmLabel={t('deleteConfirm')}
        danger
        pending={remove.isPending}
        onConfirm={() => deleting && void confirmDelete(deleting)}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

function ConfirmModal({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  pending,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const tCommon = useTranslations('Common');
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={body}
      size="sm"
      dismissible={!pending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            {tCommon('cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
