'use client';

import type { Order } from '@bloom-builder/shared';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { FormAlert } from '@/components/ui/FormAlert';
import { Panel } from '@/components/ui/Panel';
import { useSession } from '@/lib/auth/use-session';
import type { PendingPayment } from '@/lib/checkout/session';
import { useErrorText } from '@/lib/errors';
import { formatBaht } from '@/lib/money';
import { useMockPayment } from '@/lib/queries/orders';

const STRIPE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '';
let stripePromise: Promise<Stripe | null> | null = null;
const getStripe = () => (stripePromise ??= loadStripe(STRIPE_KEY));

/** Seconds left until `iso`, ticking every second (0 once it has passed). */
export function useSecondsLeft(iso: string): number {
  const deadline = useMemo(() => new Date(iso).getTime(), [iso]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

const mmss = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Paying a `pending_payment` order (SPEC §5). Stripe: PromptPay through Stripe.js (its own QR
 * modal). Mock: a stand-in QR code and buttons that settle the payment through the api. Both show
 * how long the stems stay reserved; the page polls the order and moves on by itself.
 */
export function PaymentPanel({ order, payment }: { order: Order; payment: PendingPayment | null }) {
  const t = useTranslations('Payment');
  const secondsLeft = useSecondsLeft(order.reservationExpiresAt);

  return (
    <Panel className="flex flex-col items-center gap-5 text-center">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted tabular-nums">{order.orderNo}</p>
        <p className="text-3xl font-semibold text-price tabular-nums">
          {formatBaht(order.pricing.totalSatang)}
        </p>
      </div>

      {payment?.provider === 'mock' && payment.mockPaymentId ? (
        <MockPayment orderId={order.id} orderNo={order.orderNo} paymentId={payment.mockPaymentId} />
      ) : payment?.provider === 'stripe' && payment.clientSecret ? (
        <StripePayment clientSecret={payment.clientSecret} />
      ) : (
        <p className="max-w-sm text-sm text-muted">{t('waiting')}</p>
      )}

      <p
        className="rounded-full bg-cloud-2 px-4 py-2 text-sm text-ink tabular-nums"
        role="timer"
        aria-live="off"
      >
        {secondsLeft > 0 ? t('reservedFor', { time: mmss(secondsLeft) }) : t('timeUp')}
      </p>
      <p className="sr-only" aria-live="polite">
        {secondsLeft === 60 ? t('oneMinuteLeft') : ''}
      </p>
    </Panel>
  );
}

function MockPayment({
  orderId,
  orderNo,
  paymentId,
}: {
  orderId: string;
  orderNo: string;
  paymentId: string;
}) {
  const t = useTranslations('Payment');
  const errorText = useErrorText();
  const mock = useMockPayment(orderId);
  const [outcome, setOutcome] = useState<'succeed' | 'fail' | null>(null);

  const settle = (next: 'succeed' | 'fail') => {
    setOutcome(next);
    mock.mutate({ paymentId, outcome: next });
  };

  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-4">
      <FakeQr seed={orderNo} label={t('mock.qrLabel')} />
      <p className="text-sm text-muted">{t('mock.note')}</p>
      <div className="flex w-full flex-col gap-2">
        <Button
          block
          loading={mock.isPending && outcome === 'succeed'}
          disabled={mock.isPending}
          onClick={() => settle('succeed')}
        >
          {t('mock.succeed')}
        </Button>
        <Button
          block
          variant="secondary"
          loading={mock.isPending && outcome === 'fail'}
          disabled={mock.isPending}
          onClick={() => settle('fail')}
        >
          {t('mock.fail')}
        </Button>
      </div>
      {mock.isError && <FormAlert message={errorText(mock.error)} className="w-full" />}
    </div>
  );
}

function StripePayment({ clientSecret }: { clientSecret: string }) {
  const t = useTranslations('Payment');
  const { user } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const stripe = STRIPE_KEY ? await getStripe() : null;
      if (!stripe) throw new Error('Stripe.js unavailable');
      const result = await stripe.confirmPromptPayPayment(clientSecret, {
        payment_method: { billing_details: { email: user?.email ?? '' } },
      });
      if (result.error) setError(t('stripe.failed'));
    } catch {
      setError(t('stripe.unavailable'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-3">
      <p className="text-sm text-muted">{t('stripe.note')}</p>
      <Button block loading={busy} onClick={() => void pay()}>
        {t('stripe.pay')}
      </Button>
      <FormAlert message={error} className="w-full" />
    </div>
  );
}

/**
 * A stand-in QR code for the mock provider: a deterministic 25×25 pattern with the three finder
 * squares, so it reads as "scan here" without encoding anything.
 */
function FakeQr({ seed, label }: { seed: string; label: string }) {
  const N = 25;
  const cells = useMemo(() => {
    let h = 2166136261;
    for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const out: [number, number][] = [];
    const finder = (x: number, y: number) =>
      (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (finder(x, y)) continue;
        h = Math.imul(h ^ (x * 31 + y), 16777619);
        if ((h >>> 0) % 100 < 46) out.push([x, y]);
      }
    }
    return out;
  }, [seed]);
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} rx={1.2} className="fill-ink" />
      <rect x={x + 1} y={y + 1} width={5} height={5} rx={0.8} className="fill-cloud" />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.6} className="fill-ink" />
    </g>
  );
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-2 -2 ${N + 4} ${N + 4}`}
      className="size-52 rounded-card bg-cloud p-2 float-sm"
    >
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} className="fill-ink" />
      ))}
      {finder(0, 0)}
      {finder(N - 7, 0)}
      {finder(0, N - 7)}
    </svg>
  );
}
