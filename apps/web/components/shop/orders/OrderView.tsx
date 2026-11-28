'use client';
import { CircleCheck, Clock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { PageShell } from '@/components/shop/PageShell';
import { StartArrangingLink } from '@/components/shop/StartArrangingLink';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { checkoutSession, type PendingPayment } from '@/lib/checkout/session';
import { celebrate } from '@/lib/motion/celebrate';
import { useOrder } from '@/lib/queries/orders';
import { routes } from '@/lib/routes';
import { rehydrateBouquet, useBuilderStore } from '@/stores/builder-store';
import { PaymentPanel } from './PaymentPanel';
import { OrderLayout, StateMessage } from './OrderLayout';

/** Empties the bouquet in progress (keeps paper/ribbon) once its order is paid. */
async function clearBuilder(): Promise<void> {
  await Promise.resolve(rehydrateBouquet());
  useBuilderStore.setState({ stems: [], history: [] });
}

/**
 * /orders/:id. Straight after checkout it is the payment screen (polling the order every 2 s):
 * paid → "order placed", and the builder is emptied; expired → say so, with a way to try again
 * (the bouquet is still in the builder). Later visits show the order's details.
 *
 * Every state shares one layout (M4.1, M4.2): desktop — the snapshot large on the left; on the
 * right the status stepper on top with "order no · placed at" under it (an expired or cancelled
 * order gets a danger band with "try again" instead), then the state (QR + countdown or success),
 * the key facts (when, to whom, total) and the folded flower list. Phones — a medium picture on
 * top, then status chip and order number, the state, the facts, the flowers and a vertical
 * stepper at the bottom.
 */
export function OrderView({ id }: { id: string }) {
  const t = useTranslations('OrderPage');
  const order = useOrder(id);
  // Set by /checkout just before it came here; the first render is a skeleton either way, so
  // reading sessionStorage during the first client render cannot cause a hydration mismatch.
  const [payment] = useState<PendingPayment | null>(() => checkoutSession.payment(id));
  const fromCheckout = payment !== null;
  const cleaned = useRef(false);

  const status = order.data?.status;
  useEffect(() => {
    if (!fromCheckout || cleaned.current || !status || status === 'pending_payment') return;
    cleaned.current = true;
    checkoutSession.setPayment(null);
    if (status !== 'expired') {
      checkoutSession.setDraft(null);
      void clearBuilder();
      // Paid straight from checkout: sound + petals over the "order placed" screen (M5.4), once
      // per order on this browser (a reload or Back shows the page without it).
      celebrate('paid', { once: `paid:${id}` });
    }
  }, [fromCheckout, status, id]);

  if (order.isPending) {
    return (
      <PageShell title={t('loadingTitle')} wide>
        <div
          role="status"
          className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-6"
        >
          <span className="sr-only">{t('loadingTitle')}</span>
          <Skeleton className="mx-auto aspect-square w-44 rounded-card sm:w-56 lg:w-full" />
          <Skeleton className="h-96 rounded-card" />
        </div>
      </PageShell>
    );
  }
  if (order.isError) {
    const missing = isApiRequestError(order.error, 'NOT_FOUND');
    return (
      <PageShell title={t('notFoundTitle')}>
        <Panel>
          {missing ? (
            <EmptyState
              message={t('notFound')}
              action={
                <Link href={routes.orders} className={buttonClasses({ variant: 'secondary' })}>
                  {t('toOrders')}
                </Link>
              }
            />
          ) : (
            <FormAlert message={t('loadError')} />
          )}
        </Panel>
      </PageShell>
    );
  }

  const o = order.data;
  if (o.status === 'pending_payment') {
    return (
      <OrderLayout order={o} title={t('payTitle')} showOrderNo>
        <PaymentPanel order={o} payment={payment} />
      </OrderLayout>
    );
  }
  if (o.status === 'expired') {
    const failed = o.payment.status === 'failed';
    return (
      <OrderLayout
        order={o}
        title={failed ? t('failedTitle') : t('expiredTitle')}
        showOrderNo
        stateOnDesktop={false}
      >
        <StateMessage
          icon={<Clock aria-hidden strokeWidth={1.8} className="size-6" />}
          tone="danger"
          body={failed ? t('failedBody') : t('expiredBody')}
          actions={
            <>
              <Link href={routes.checkout} className={buttonClasses({ size: 'sm' })}>
                {t('tryAgain')}
              </Link>
              <Link
                href={routes.builder}
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                {t('editBouquet')}
              </Link>
            </>
          }
        />
      </OrderLayout>
    );
  }
  if (fromCheckout) {
    return (
      <OrderLayout order={o} title={t('successTitle')} showOrderNo>
        <StateMessage
          icon={<CircleCheck aria-hidden strokeWidth={1.8} className="size-6" />}
          tone="success"
          body={t('successBody')}
          live
          actions={
            <>
              <Link
                href={routes.orders}
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                {t('toOrders')}
              </Link>
              <StartArrangingLink
                href={routes.builder}
                className={buttonClasses({ variant: 'ghost', size: 'sm' })}
              >
                {t('arrangeAnother')}
              </StartArrangingLink>
            </>
          }
        />
      </OrderLayout>
    );
  }
  return <OrderLayout order={o} title={t('title', { orderNo: o.orderNo })} showCard />;
}
