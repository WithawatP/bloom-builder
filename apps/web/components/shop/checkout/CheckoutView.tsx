'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { StartArrangingLink } from '@/components/shop/StartArrangingLink';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { checkoutSession, type CheckoutDraft } from '@/lib/checkout/session';
import { useCatalog } from '@/lib/queries/catalog';
import { routes } from '@/lib/routes';
import { useBouquetRestored, useBuilderStore } from '@/stores/builder-store';
import { CheckoutForm } from './CheckoutForm';

/**
 * /checkout (SPEC §5, §8; M4.1 layout): everything important visible without scrolling.
 * Desktop (`lg`): the bouquet and one "deliver to" card (address + date and slot dropdowns) on the
 * left; on the right, sticky, the card message, the price, pay, then what is missing / errors and
 * the reservation note. Phones: the same order in one column, the flower list folded, date and slot
 * in a bottom sheet, and pay in a bar at the bottom. The price is display only — the api recomputes.
 */
export function CheckoutView() {
  const t = useTranslations('Checkout');
  const catalog = useCatalog();
  const bouquetRestored = useBouquetRestored();
  // Read after mount (sessionStorage), so the server and the first client render agree.
  const [draft, setDraft] = useState<CheckoutDraft | null | undefined>(undefined);
  useEffect(() => {
    void Promise.resolve().then(() => setDraft(checkoutSession.draft()));
  }, []);
  const restored = bouquetRestored && draft !== undefined;

  const stems = useBuilderStore((s) => s.stems);

  if (!restored || catalog.isPending) {
    return (
      <div role="status" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
        <span className="sr-only">{t('loading')}</span>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-56 rounded-card" />
          <Skeleton className="h-56 rounded-card" />
        </div>
        <Skeleton className="h-96 rounded-card max-lg:hidden" />
      </div>
    );
  }
  if (catalog.isError) {
    return <FormAlert message={t('loadError')} />;
  }
  if (stems.length === 0) {
    return (
      <Panel>
        <EmptyState
          message={t('empty')}
          action={
            <StartArrangingLink
              href={routes.builder}
              className={buttonClasses({ variant: 'secondary' })}
            >
              {t('toBuilder')}
            </StartArrangingLink>
          }
        />
      </Panel>
    );
  }
  return <CheckoutForm catalog={catalog.data} draft={draft ?? null} />;
}
