'use client';

import type { Locale } from '@bloom-builder/shared';
import { Printer } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { BouquetSnapshot } from '@/components/shop/orders/BouquetSnapshot';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { useErrorText } from '@/lib/errors';
import { formatDateTime, formatLongDate, formatSlot } from '@/lib/format-date';
import { useAdminOrder } from '@/lib/queries/admin';
import { adminOrderPath } from '@/lib/routes';
import { AdminPageHeader, LoadError, Swatch, usePersonName } from '../ui';
import { stemGroups } from './OrderDetail';

/**
 * The arrangement sheet (/admin/orders/:id/print): what the florist needs on the bench — picture,
 * flowers by count, paper and ribbon, card message, where it goes. One A4 page; the print
 * stylesheet drops the back-office frame and the buttons, and keeps colour swatches.
 */
export function PrintSheet({ id }: { id: string }) {
  const t = useTranslations('Admin.print');
  const tProvince = useTranslations('Province');
  const tBrand = useTranslations('Brand');
  const personName = usePersonName();
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const { data: order, error, refetch } = useAdminOrder(id);

  if (error && !order)
    return <LoadError message={errorText(error)} onRetry={() => void refetch()} />;
  if (!order) return <Skeleton className="h-[600px] w-full rounded-card" />;
  const a = order.delivery.address;

  return (
    <>
      <div className="print:hidden">
        <AdminPageHeader
          back={{ href: adminOrderPath(order.id), label: t('back') }}
          title={t('title')}
          description={t('hint')}
          actions={
            <Button
              onClick={() => window.print()}
              icon={<Printer aria-hidden strokeWidth={1.8} className="size-4" />}
            >
              {t('print')}
            </Button>
          }
        />
      </div>

      <article
        aria-label={t('title')}
        className="mx-auto max-w-[800px] rounded-card bg-cloud p-6 shadow-sm md:p-8 print:max-w-none print:rounded-none print:bg-transparent print:p-0 print:shadow-none [print-color-adjust:exact]"
      >
        <header className="mb-5 flex flex-wrap items-end justify-between gap-2 border-b border-line pb-4">
          <div>
            {/* The ink-only mark: prints the same on any printer, the lines between facets show the paper. */}
            <p className="mb-2 flex items-center gap-2 text-base font-medium text-ink">
              <BrandMark mono className="size-8" />
              <span>{tBrand('name')}</span>
            </p>
            <p className="text-xs text-muted">{t('title')}</p>
            <h2 className="text-2xl font-medium tabular-nums">{order.orderNo}</h2>
          </div>
          <div className="text-right">
            <p className="text-lg font-medium">{formatLongDate(order.delivery.date, locale)}</p>
            <p className="text-sm text-muted">
              {t('slot', { slot: formatSlot(order.delivery.slot) })}
            </p>
          </div>
        </header>

        <div className="grid gap-6 sm:grid-cols-[240px_1fr] print:grid-cols-[220px_1fr]">
          <BouquetSnapshot
            src={order.snapshotImageUrl}
            alt={t('snapshotAlt')}
            size={480}
            className="aspect-square w-full rounded-field object-cover"
            iconClassName="size-16"
            loading="eager"
          />
          <div className="flex flex-col gap-4">
            <section>
              <h3 className="mb-2 text-sm font-medium text-muted">
                {t('flowers', { count: order.stems.length })}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {stemGroups(order).map((g) => (
                  <li key={g.flowerId} className="flex items-center gap-3 text-base">
                    <Swatch color={g.colorHex} className="size-5" />
                    <span>{g.name[locale]}</span>
                    <span className="ml-auto text-lg font-medium tabular-nums">×{g.count}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="grid grid-cols-2 gap-3">
              <div>
                <h3 className="mb-1 text-sm font-medium text-muted">{t('paper')}</h3>
                <p className="flex items-center gap-2">
                  <Swatch color={order.paper.colorHex} className="size-5" />
                  {order.paper.name[locale]}
                </p>
              </div>
              <div>
                <h3 className="mb-1 text-sm font-medium text-muted">{t('ribbon')}</h3>
                <p className="flex items-center gap-2">
                  <Swatch color={order.ribbon.colorHex} className="size-5" />
                  {order.ribbon.name[locale]}
                </p>
              </div>
            </section>
          </div>
        </div>

        <section className="mt-6 rounded-field border border-line p-4">
          <h3 className="mb-2 text-sm font-medium text-muted">{t('card')}</h3>
          <p className="min-h-12 text-lg whitespace-pre-wrap">
            {order.delivery.cardMessage ?? <span className="text-muted">{t('noCard')}</span>}
          </p>
        </section>

        <section className="mt-6 grid gap-1">
          <h3 className="mb-1 text-sm font-medium text-muted">{t('deliverTo')}</h3>
          <p className="text-base font-medium">
            {a.recipientName} · <span className="tabular-nums">{a.recipientPhone}</span>
          </p>
          <p>
            {a.line1} {a.subdistrict} {a.district} {tProvince(a.province)} {a.postcode}
          </p>
          {a.note && <p className="text-muted">{t('note', { note: a.note })}</p>}
        </section>

        <footer className="mt-6 border-t border-line pt-3 text-xs text-muted">
          {t('footer', {
            name: personName(order.customer),
            at: formatDateTime(order.createdAt, locale),
          })}
        </footer>
      </article>
    </>
  );
}
