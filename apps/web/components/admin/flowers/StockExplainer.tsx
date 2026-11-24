'use client';

import { LOT_EXPIRING_SOON_DAYS } from '@bloom-builder/shared';
import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Two sentences for someone who has never seen the system: what FIFO means here and how
 * "sellable" is counted (docs/SPEC.md §3). Shown under the flowers and flower-detail headers.
 */
export function StockExplainer() {
  const t = useTranslations('Admin.stockHelp');
  return (
    <aside className="mb-5 flex gap-3 rounded-card bg-cloud-2 p-4 text-sm">
      <Info aria-hidden strokeWidth={1.8} className="mt-0.5 size-5 shrink-0 text-muted" />
      <div className="flex flex-col gap-1.5">
        <p>
          <span className="font-medium">{t('fifoTitle')}</span> {t('fifo')}
        </p>
        <p>
          <span className="font-medium">{t('sellableTitle')}</span> {t('sellable')}
        </p>
        <p className="text-muted">{t('expiring', { days: LOT_EXPIRING_SOON_DAYS })}</p>
      </div>
    </aside>
  );
}
