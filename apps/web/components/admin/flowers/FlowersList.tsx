'use client';

import {
  type AdminFlowerRow,
  LOT_EXPIRING_SOON_DAYS,
  LOW_STOCK_STEMS,
  type Locale,
} from '@bloom-builder/shared';
import { Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FlowerThumb } from '@/components/builder/FlowerThumb';
import { Button } from '@/components/ui/Button';
import { Chip, ChipButton } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Link } from '@/i18n/navigation';
import { useErrorText } from '@/lib/errors';
import { formatMediumDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAdminFlowers } from '@/lib/queries/admin';
import { adminFlowerPath } from '@/lib/routes';
import { AdminPageHeader, DataTable, LoadError, Swatch, TableSkeleton, Td, Th } from '../ui';
import { useUrlState } from '../use-url-state';
import { FlowerFormModal } from './FlowerFormModal';
import { StockExplainer } from './StockExplainer';

const VIEWS = ['all', 'low', 'expiring', 'waste', 'off'] as const;
type View = (typeof VIEWS)[number];

const live = (f: AdminFlowerRow) => !f.deletedAt;
const FILTERS: Record<View, (f: AdminFlowerRow) => boolean> = {
  all: live,
  low: (f) => live(f) && f.isActive && f.stock.sellableTomorrow < LOW_STOCK_STEMS,
  expiring: (f) => live(f) && f.stock.expiringSoonQty > 0,
  waste: (f) => f.stock.expiredLeftoverQty > 0,
  off: (f) => live(f) && !f.isActive,
};

/**
 * /admin/flowers (docs/SPEC.md §8): every flower with price and stock figures — sellable
 * tomorrow, stems in lots expiring within LOT_EXPIRING_SOON_DAYS, stems left in expired lots — and
 * whether it is on sale. Views (`?view=low|expiring|waste|off`) are what the dashboard links to.
 */
export function FlowersList() {
  const t = useTranslations('Admin.flowers');
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const [params, set] = useUrlState();
  const view: View = (VIEWS as readonly string[]).includes(params.view ?? '')
    ? (params.view as View)
    : 'all';
  const { data, error, refetch, isPending } = useAdminFlowers();
  const [creating, setCreating] = useState(false);
  const rows = (data ?? []).filter(FILTERS[view]);
  const modelKeys = (data ?? []).map((f) => f.modelKey);

  return (
    <>
      <AdminPageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button
            onClick={() => setCreating(true)}
            icon={<Plus aria-hidden strokeWidth={2} className="size-4" />}
          >
            {t('add')}
          </Button>
        }
      />
      <StockExplainer />

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('views')}>
        {VIEWS.map((v) => (
          <ChipButton
            key={v}
            selected={view === v}
            onClick={() => set({ view: v === 'all' ? '' : v })}
            className="shrink-0"
          >
            {t(`view.${v}`, { n: LOW_STOCK_STEMS, days: LOT_EXPIRING_SOON_DAYS })}
            {data && (
              <span className="text-xs text-muted tabular-nums">
                {data.filter(FILTERS[v]).length}
              </span>
            )}
          </ChipButton>
        ))}
      </div>

      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : isPending || !data ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <DataTable label={t('title')} minWidth={900}>
          <thead>
            <tr>
              <Th>{t('name')}</Th>
              <Th>{t('color')}</Th>
              <Th className="text-right">{t('price')}</Th>
              <Th className="text-right">{t('sellable')}</Th>
              <Th>{t('expiringCol', { days: LOT_EXPIRING_SOON_DAYS })}</Th>
              <Th className="text-right">{t('wasteCol')}</Th>
              <Th>{t('status')}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.id} className="relative hover:bg-cloud-2/60">
                <Td>
                  <div className="flex items-center gap-3">
                    <FlowerThumb flower={f} className="size-9 shrink-0" />
                    <div className="flex flex-col">
                      <Link
                        href={adminFlowerPath(f.id)}
                        className="font-medium after:absolute after:inset-0 hover:underline"
                      >
                        {f.name[locale]}
                      </Link>
                      <span className="text-xs text-muted">
                        {f.name[locale === 'th' ? 'en' : 'th']}
                      </span>
                    </div>
                  </div>
                </Td>
                <Td>
                  <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
                    <Swatch color={f.colorHex} />
                    {f.colorHex}
                  </span>
                </Td>
                <Td className="text-right tabular-nums">{formatBaht(f.pricePerStemSatang)}</Td>
                <Td
                  className={
                    f.stock.sellableTomorrow === 0
                      ? 'text-right font-medium text-danger tabular-nums'
                      : f.stock.sellableTomorrow < LOW_STOCK_STEMS
                        ? 'text-right font-medium tabular-nums'
                        : 'text-right tabular-nums'
                  }
                >
                  {f.stock.sellableTomorrow === 0 ? t('soldOut') : f.stock.sellableTomorrow}
                </Td>
                <Td className="text-sm">
                  {f.stock.expiringSoonQty > 0 ? (
                    <span>
                      {t('expiringValue', {
                        qty: f.stock.expiringSoonQty,
                        lots: f.stock.expiringSoonLots,
                      })}
                    </span>
                  ) : f.stock.nextExpiry ? (
                    <span className="text-muted">
                      {t('nextExpiry', { date: formatMediumDate(f.stock.nextExpiry, locale) })}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </Td>
                <Td
                  className={
                    f.stock.expiredLeftoverQty > 0
                      ? 'text-right text-danger tabular-nums'
                      : 'text-right text-muted tabular-nums'
                  }
                >
                  {f.stock.expiredLeftoverQty || '—'}
                </Td>
                <Td>
                  {f.deletedAt ? (
                    <Chip dot="danger">{t('deleted')}</Chip>
                  ) : f.isActive ? (
                    <Chip dot="olive">{t('onSale')}</Chip>
                  ) : (
                    <Chip dot="muted">{t('offSale')}</Chip>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {creating && (
        <FlowerFormModal open onClose={() => setCreating(false)} modelKeysInUse={modelKeys} />
      )}
    </>
  );
}
