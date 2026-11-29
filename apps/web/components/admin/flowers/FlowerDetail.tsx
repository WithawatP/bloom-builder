'use client';

import {
  catalogStockDate,
  ErrorCode,
  LOT_EXPIRING_SOON_DAYS,
  type Locale,
  type StockLot,
} from '@bloom-builder/shared';
import { PackagePlus, Pencil } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FlowerThumb } from '@/components/builder/FlowerThumb';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Menu } from '@/components/ui/Menu';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { isApiRequestError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useErrorText } from '@/lib/errors';
import { formatDateTime, formatMediumDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAdminFlower, useAdminFlowers, useDeleteLot, useLots } from '@/lib/queries/admin';
import { adminRoutes } from '@/lib/routes';
import { AdminPageHeader, DataTable, LoadError, TableSkeleton, Td, Th } from '../ui';
import { FlowerFormModal } from './FlowerFormModal';
import { AdjustLotModal, ReceiveLotModal } from './LotModals';
import { StockExplainer } from './StockExplainer';
import { useLingering } from '@/lib/motion/use-lingering';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

function Figure({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone?: 'danger';
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-card bg-cloud p-4 shadow-sm">
      <span className="text-xs text-muted">{label}</span>
      <span
        className={cn('text-xl font-semibold tabular-nums', tone === 'danger' && 'text-danger')}
      >
        {value}
      </span>
    </div>
  );
}

/**
 * /admin/flowers/:id (docs/SPEC.md §8): the flower's lots in FIFO order (oldest received first —
 * the order checkout takes stems in), expired lots and lots expiring within
 * LOT_EXPIRING_SOON_DAYS highlighted; receive a lot, write stems off with a reason, delete a lot
 * nothing has left yet.
 */
export function FlowerDetail({ id }: { id: string }) {
  const t = useTranslations('Admin.flowerDetail');
  const tLots = useTranslations('Admin.lots');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const errorText = useErrorText();
  const flower = useAdminFlower(id);
  const lots = useLots(id);
  const all = useAdminFlowers();
  const del = useDeleteLot(id);
  const [editing, setEditing] = useState(false);
  const editShown = useLingering(editing);
  const [receiving, setReceiving] = useState(false);
  const [adjusting, setAdjusting] = useState<StockLot | null>(null);
  const [deleting, setDeleting] = useState<StockLot | null>(null);

  if (flower.error && !flower.data) {
    return <LoadError message={errorText(flower.error)} onRetry={() => void flower.refetch()} />;
  }
  if (!flower.data) return <Skeleton className="h-64 w-full rounded-card" />;
  const f = flower.data;
  const rows = lots.data ?? [];
  const tomorrow = catalogStockDate();
  const sellable = rows
    .filter((l) => l.expiresAt >= tomorrow)
    .reduce((s, l) => s + l.quantityRemaining, 0);
  const left = rows.filter((l) => !l.isExpired).reduce((s, l) => s + l.quantityRemaining, 0);
  const soon = rows.filter((l) => l.isExpiringSoon).reduce((s, l) => s + l.quantityRemaining, 0);
  const waste = rows.filter((l) => l.isExpired).reduce((s, l) => s + l.quantityRemaining, 0);
  /** FIFO position among lots that can still be sold (the order checkout takes stems in). */
  const sellableLots = rows.filter((l) => !l.isExpired && l.quantityRemaining > 0);
  const fifoPosition = new Map(sellableLots.map((l, i) => [l.id, i + 1]));

  return (
    <>
      <AdminPageHeader
        back={{ href: adminRoutes.flowers, label: t('back') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <FlowerThumb flower={f} className="size-10" />
            {f.name[locale]}
            {f.deletedAt ? (
              <Chip dot="danger">{t('deleted')}</Chip>
            ) : f.isActive ? (
              <Chip dot="olive">{t('onSale')}</Chip>
            ) : (
              <Chip dot="muted">{t('offSale')}</Chip>
            )}
          </span>
        }
        description={t('summary', {
          price: formatBaht(f.pricePerStemSatang),
          model: f.modelKey,
          slug: f.slug,
        })}
        actions={
          f.deletedAt ? null : (
            <>
              <Button
                variant="secondary"
                onClick={() => setEditing(true)}
                icon={<Pencil aria-hidden strokeWidth={1.8} className="size-4" />}
              >
                {t('edit')}
              </Button>
              <Button
                onClick={() => setReceiving(true)}
                icon={<PackagePlus aria-hidden strokeWidth={1.8} className="size-4" />}
              >
                {t('receive')}
              </Button>
            </>
          )
        }
      />
      <StockExplainer />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Figure
          label={t('sellable')}
          value={sellable}
          tone={sellable === 0 ? 'danger' : undefined}
        />
        <Figure label={t('left')} value={left} />
        <Figure label={t('soon', { days: LOT_EXPIRING_SOON_DAYS })} value={soon} />
        <Figure label={t('waste')} value={waste} tone={waste > 0 ? 'danger' : undefined} />
      </div>

      <h2 className="mb-3 text-base font-medium">{t('lotsTitle')}</h2>
      {lots.error && !lots.data ? (
        <LoadError message={errorText(lots.error)} onRetry={() => void lots.refetch()} />
      ) : !lots.data ? (
        <TableSkeleton rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState message={t('noLots')} flowerColor={f.colorHex} />
      ) : (
        <>
          <div className="mb-2 flex flex-wrap gap-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-3 rounded-[4px] bg-cloud-2 shadow-[inset_0_0_0_1px_var(--color-line)]"
              />
              {t('legendExpired')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-[4px] bg-salmon/40" />
              {t('legendSoon', { days: LOT_EXPIRING_SOON_DAYS })}
            </span>
          </div>
          {/* Narrow (portrait iPad): received/remaining in one cell, no "by", actions in ⋯. */}
          <DataTable label={t('lotsTitle')} minWidth={640}>
            <thead>
              <tr>
                <Th>{t('fifo')}</Th>
                <Th>{t('receivedAt')}</Th>
                <Th>{t('expiresAt')}</Th>
                <Th className="text-right @max-4xl:hidden">{t('receivedQty')}</Th>
                <Th className="text-right">{t('remaining')}</Th>
                <Th>{t('note')}</Th>
                <Th className="@max-5xl:hidden">{t('by')}</Th>
                <Th>
                  <span className="sr-only">{t('actions')}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lot) => {
                const position = fifoPosition.get(lot.id);
                const untouched = lot.quantityRemaining === lot.quantityReceived;
                return (
                  <tr
                    key={lot.id}
                    className={cn(
                      lot.isExpired && 'bg-danger/10',
                      lot.isExpiringSoon && 'bg-salmon/20',
                    )}
                  >
                    <Td className="tabular-nums">
                      {position ? `#${position}` : <span className="text-muted">—</span>}
                    </Td>
                    <Td className="whitespace-nowrap tabular-nums">
                      {formatDateTime(lot.receivedAt, locale)}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {formatMediumDate(lot.expiresAt, locale)}
                      {lot.isExpired && (
                        <span className="ml-2 text-xs text-danger">{t('expired')}</span>
                      )}
                      {lot.isExpiringSoon && (
                        <span className="ml-2 text-xs text-ink">{t('expiringSoon')}</span>
                      )}
                    </Td>
                    <Td className="text-right tabular-nums @max-4xl:hidden">
                      {lot.quantityReceived}
                    </Td>
                    <Td className="text-right tabular-nums">
                      <span className="font-medium">{lot.quantityRemaining}</span>
                      <span className="text-xs text-muted @4xl:hidden">
                        {' / '}
                        {lot.quantityReceived}
                      </span>
                      {lot.wastedQty > 0 && (
                        <span className="block text-xs text-danger">
                          {t('wasted', { qty: lot.wastedQty })}
                        </span>
                      )}
                    </Td>
                    <Td className="max-w-64 text-xs">
                      {lot.note && <span className="block text-ink">{lot.note}</span>}
                      {lot.adjustments.map((a, i) => (
                        <span key={i} className="block text-muted">
                          {t('adjustment', {
                            qty: a.qty,
                            reason: a.reason,
                            name: a.byName ?? '—',
                            at: formatDateTime(a.at, locale),
                          })}
                        </span>
                      ))}
                      {!lot.note && lot.adjustments.length === 0 && (
                        <span className="text-muted">—</span>
                      )}
                    </Td>
                    <Td className="text-xs @max-5xl:hidden">
                      {lot.createdByName ?? <span className="text-muted">{t('seed')}</span>}
                    </Td>
                    <Td>
                      <Menu
                        label={t('lotActions', { date: formatMediumDate(lot.expiresAt, locale) })}
                        className="flex justify-end @4xl:hidden"
                        items={[
                          {
                            key: 'writeOff',
                            label: t('writeOff'),
                            disabled: lot.quantityRemaining === 0 || Boolean(f.deletedAt),
                            onSelect: () => setAdjusting(lot),
                          },
                          {
                            key: 'delete',
                            label: untouched ? t('delete') : t('cannotDelete'),
                            tone: 'danger',
                            disabled: !untouched,
                            onSelect: () => setDeleting(lot),
                          },
                        ]}
                      />
                      <div className="flex justify-end gap-1 @max-4xl:hidden">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={lot.quantityRemaining === 0 || Boolean(f.deletedAt)}
                          onClick={() => setAdjusting(lot)}
                        >
                          {t('writeOff')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="not-disabled:hover:text-danger"
                          disabled={!untouched}
                          title={untouched ? undefined : t('cannotDelete')}
                          onClick={() => setDeleting(lot)}
                        >
                          {t('delete')}
                        </Button>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        </>
      )}

      {editShown && (
        <FlowerFormModal
          open={editing}
          onClose={() => setEditing(false)}
          flower={f}
          modelKeysInUse={(all.data ?? []).map((x) => x.modelKey)}
        />
      )}
      <ReceiveLotModal
        open={receiving}
        onClose={() => setReceiving(false)}
        flowerId={f.id}
        flowerName={f.name[locale]}
      />
      <AdjustLotModal lot={adjusting} flowerId={f.id} onClose={() => setAdjusting(null)} />
      <ConfirmModal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={tLots('deleteTitle')}
        description={deleting ? tLots('deleteBody', { qty: deleting.quantityReceived }) : undefined}
        confirmLabel={t('delete')}
        pending={del.isPending}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await del.mutateAsync(deleting.id);
            setDeleting(null);
            toast(tLots('deleted'));
          } catch (err) {
            toast(
              isApiRequestError(err, ErrorCode.LOT_IN_USE) ? t('cannotDelete') : errorText(err),
            );
            setDeleting(null);
          }
        }}
      />
    </>
  );
}
