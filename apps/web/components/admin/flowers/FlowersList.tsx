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
import { useTabIndicator } from '@/components/ui/TabIndicator';
import { EmptyState } from '@/components/ui/EmptyState';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useErrorText } from '@/lib/errors';
import { formatMediumDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAdminFlowers } from '@/lib/queries/admin';
import { adminFlowerPath } from '@/lib/routes';
import { AdminPageHeader, DataTable, LoadError, Swatch, TableSkeleton, Td, Th } from '../ui';
import { useUrlState } from '../use-url-state';
import { FlowerFormModal } from './FlowerFormModal';
import { StockExplainer } from './StockExplainer';
import { useLingering } from '@/lib/motion/use-lingering';

const VIEWS = ['all', 'low', 'expiring', 'waste', 'off'] as const;
type View = (typeof VIEWS)[number];

const live = (f: AdminFlowerRow) => !f.deletedAt;

function SaleChip({ flower: f }: { flower: AdminFlowerRow }) {
  const t = useTranslations('Admin.flowers');
  if (f.deletedAt) return <Chip dot="danger">{t('deleted')}</Chip>;
  return f.isActive ? (
    <Chip dot="olive">{t('onSale')}</Chip>
  ) : (
    <Chip dot="muted">{t('offSale')}</Chip>
  );
}

/** "Sold out" in danger, low stock in medium weight. */
function sellableClass(f: AdminFlowerRow): string {
  if (f.stock.sellableTomorrow === 0) return 'font-medium text-danger';
  return f.stock.sellableTomorrow < LOW_STOCK_STEMS ? 'font-medium' : '';
}

function ExpiringText({ flower: f }: { flower: AdminFlowerRow }) {
  const t = useTranslations('Admin.flowers');
  const locale = useLocale() as Locale;
  if (f.stock.expiringSoonQty > 0) {
    return (
      <span>
        {t('expiringValue', { qty: f.stock.expiringSoonQty, lots: f.stock.expiringSoonLots })}
      </span>
    );
  }
  if (f.stock.nextExpiry) {
    return (
      <span className="text-muted">
        {t('nextExpiry', { date: formatMediumDate(f.stock.nextExpiry, locale) })}
      </span>
    );
  }
  return <span className="text-muted">—</span>;
}

/** Phones (M5.1): one readable card per flower — name, sellable tomorrow, expiring, waste. */
function FlowerCard({ flower: f }: { flower: AdminFlowerRow }) {
  const t = useTranslations('Admin.flowers');
  const locale = useLocale() as Locale;
  return (
    <Link
      href={adminFlowerPath(f.id)}
      className="flex flex-col gap-3 rounded-card bg-cloud p-4 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <FlowerThumb flower={f} className="size-10 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium">{f.name[locale]}</span>
          <span className="text-xs text-muted tabular-nums">
            {t('perStem', { price: formatBaht(f.pricePerStemSatang) })}
          </span>
        </div>
        <SaleChip flower={f} />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted">{t('sellable')}</dt>
          <dd className={cn('tabular-nums', sellableClass(f))}>
            {f.stock.sellableTomorrow === 0 ? t('soldOut') : f.stock.sellableTomorrow}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted">
            {t('expiringCol', { days: LOT_EXPIRING_SOON_DAYS })}
          </dt>
          <dd className="text-xs">
            <ExpiringText flower={f} />
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted">{t('wasteCol')}</dt>
          <dd
            className={cn(
              'tabular-nums',
              f.stock.expiredLeftoverQty > 0 ? 'text-danger' : 'text-muted',
            )}
          >
            {f.stock.expiredLeftoverQty || '—'}
          </dd>
        </div>
      </dl>
    </Link>
  );
}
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
  const createShown = useLingering(creating);
  const [viewTabsRef, viewTabsState, viewTabsIndicator] = useTabIndicator<HTMLDivElement>(
    view,
    'rounded-full bg-cloud float-md',
  );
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

      <div className="mb-4 overflow-x-auto pb-1">
        <div
          ref={viewTabsRef}
          data-tabs={viewTabsState}
          role="group"
          aria-label={t('views')}
          className="relative flex w-max gap-2"
        >
          {viewTabsIndicator}
          {VIEWS.map((v) => (
            <ChipButton
              key={v}
              data-tab={v}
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
      </div>

      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : isPending || !data ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <>
          <ul className="flex flex-col gap-3 md:hidden" aria-label={t('title')}>
            {rows.map((f) => (
              <li key={f.id}>
                <FlowerCard flower={f} />
              </li>
            ))}
          </ul>
          {/* Narrow (portrait iPad): no colour code, the price under the name. */}
          <DataTable label={t('title')} className="hidden md:block">
            <thead>
              <tr>
                <Th>{t('name')}</Th>
                <Th className="@max-5xl:hidden">{t('color')}</Th>
                <Th className="text-right @max-3xl:hidden">{t('price')}</Th>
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
                          <span className="tabular-nums @3xl:hidden">
                            {' · '}
                            {t('perStem', { price: formatBaht(f.pricePerStemSatang) })}
                          </span>
                        </span>
                      </div>
                    </div>
                  </Td>
                  <Td className="@max-5xl:hidden">
                    <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
                      <Swatch color={f.colorHex} />
                      {f.colorHex}
                    </span>
                  </Td>
                  <Td className="text-right tabular-nums @max-3xl:hidden">
                    {formatBaht(f.pricePerStemSatang)}
                  </Td>
                  <Td className={cn('text-right tabular-nums', sellableClass(f))}>
                    {f.stock.sellableTomorrow === 0 ? t('soldOut') : f.stock.sellableTomorrow}
                  </Td>
                  <Td className="text-sm">
                    <ExpiringText flower={f} />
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
                    <SaleChip flower={f} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </>
      )}
      {createShown && (
        <FlowerFormModal
          open={creating}
          onClose={() => setCreating(false)}
          modelKeysInUse={modelKeys}
        />
      )}
    </>
  );
}
