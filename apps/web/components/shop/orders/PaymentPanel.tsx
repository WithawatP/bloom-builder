'use client';

import type { Order, PaymentQr } from '@bloom-builder/shared';
import { Download, ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { qrMatrix, qrPath, QR_QUIET_ZONE } from '@/lib/checkout/qr';
import { cn } from '@/lib/cn';
import { formatBaht } from '@/lib/money';

/** Seconds left until `iso`, ticking every second (0 once it has passed; null for no deadline). */
export function useSecondsLeft(iso: string): number;
export function useSecondsLeft(iso: string | null): number | null;
export function useSecondsLeft(iso: string | null): number | null {
  const deadline = useMemo(() => (iso ? new Date(iso).getTime() : null), [iso]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

const mmss = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Paying a `pending_payment` order (SPEC §5, M7.1): the PromptPay QR from the api beside the amount
 * and the time the stems are held. The page polls the order (useOrder) and moves on by itself.
 *
 * - Live (Stripe `sk_live_`): Stripe's QR image, to scan with a banking app; phones (< md) also
 *   get "Save QR", since nobody can scan their own screen.
 * - Test mode (Stripe `sk_test_` or the mock, decided by the api): Stripe's test QR works in no
 *   app, so the QR drawn here opens the provider's test page — scan it with a phone camera, which
 *   offers "simulate scan". The same link is a button under the QR; on phones it is the main one.
 *
 * No QR once it or the reservation runs out; the status (expired, paid) follows on the next poll.
 */
export function PaymentPanel({ order }: { order: Order }) {
  const t = useTranslations('Payment');
  const secondsLeft = useSecondsLeft(order.reservationExpiresAt);
  const qr = order.payment.qr;
  const qrSecondsLeft = useSecondsLeft(qr?.expiresAt ?? null);
  const showQr = qr !== null && secondsLeft > 0 && qrSecondsLeft !== 0;
  const amount = formatBaht(order.pricing.totalSatang);

  const summary = (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted">{t('amount')}</span>
      <span className="text-3xl font-semibold text-price tabular-nums">{amount}</span>
      <p
        className="mt-1 self-start rounded-full bg-cloud-2 px-3 py-1.5 text-sm text-ink tabular-nums"
        role="timer"
        aria-live="off"
      >
        {secondsLeft > 0 ? t('reservedFor', { time: mmss(secondsLeft) }) : t('timeUp')}
      </p>
      <p className="sr-only" aria-live="polite">
        {secondsLeft === 60 ? t('oneMinuteLeft') : ''}
      </p>
    </div>
  );

  if (!showQr) {
    const message =
      secondsLeft === 0 ? null : qr && qrSecondsLeft === 0 ? t('qr.expired') : t('qr.preparing');
    return (
      <div className="flex flex-col gap-4">
        {summary}
        {message && (
          <p className="text-sm text-muted" role="status">
            {message}
          </p>
        )}
      </div>
    );
  }

  return (
    // The QR sits in the vertical middle of the row it shares with the amount and buttons; on a
    // phone it comes first, centred, large enough to scan from another screen.
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
      <figure className="flex shrink-0 flex-col items-center gap-2">
        {qr.testMode ? (
          <DrawnQr text={qr.hostedInstructionsUrl} label={t('qr.testLabel')} />
        ) : (
          <ProviderQrImage qr={qr} label={t('qr.label', { amount })} />
        )}
        {qr.testMode && (
          <figcaption className="rounded-full bg-peach px-3 py-1 text-xs text-ink">
            {t('qr.testBadge')}
          </figcaption>
        )}
      </figure>
      <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
        {summary}
        <p className="text-sm text-muted">{qr.testMode ? t('qr.testNote') : t('qr.note')}</p>
        {qr.testMode ? (
          <SimulateLink href={qr.hostedInstructionsUrl} />
        ) : (
          <SaveQrButton qr={qr} orderNo={order.orderNo} />
        )}
      </div>
    </div>
  );
}

/** The QR tile: a cloud card with the code, sized to scan easily on a 375px screen. */
const tile = 'size-56 rounded-card bg-cloud p-2 float-sm sm:size-52';

/** Test mode: the QR of the test page, in `ink` on `cloud` (≈10:1, read by any camera). */
function DrawnQr({ text, label }: { text: string; label: string }) {
  const matrix = useMemo(() => qrMatrix(text), [text]);
  const side = matrix.size + QR_QUIET_ZONE * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${side} ${side}`}
      shapeRendering="crispEdges"
      className={tile}
      data-qr-text={text}
    >
      <rect width={side} height={side} rx={2} className="fill-cloud" />
      <path d={qrPath(matrix)} className="fill-ink" />
    </svg>
  );
}

/** Live: Stripe's QR image (SVG, else PNG), served by Stripe — we keep no copy. */
function ProviderQrImage({ qr, label }: { qr: PaymentQr; label: string }) {
  const src = qr.imageUrlSvg ?? qr.imageUrlPng;
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Stripe's own QR URL; next/image would proxy and cache a payment code
    <img src={src} alt={label} width={224} height={224} className={cn(tile, 'object-contain')} />
  );
}

/** Test mode: open the provider's test page ("simulate scan") in a new tab. */
function SimulateLink({ href }: { href: string }) {
  const t = useTranslations('Payment');
  const content = (
    <>
      <ExternalLink aria-hidden strokeWidth={1.8} className="size-4" />
      {t('qr.simulate')}
      <span className="sr-only">{t('qr.newTab')}</span>
    </>
  );
  // Phones scan nothing on their own screen, so the link is the main button there; beside a
  // scannable QR on a wider screen it is the secondary way. (The wrappers switch them: `hidden`
  // on the link itself would lose to the button's own `inline-flex`.)
  return (
    <>
      <div className="md:hidden">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses({ block: true })}
        >
          {content}
        </a>
      </div>
      <div className="hidden md:block">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses({ variant: 'secondary', block: true })}
        >
          {content}
        </a>
      </div>
    </>
  );
}

/**
 * Phones (< md): download Stripe's PNG to pick it from the banking app's scan screen. A blob link
 * saves it under our name; if Stripe's image cannot be fetched from here (CORS), it opens in a new
 * tab to save with a long press.
 */
function SaveQrButton({ qr, orderNo }: { qr: PaymentQr; orderNo: string }) {
  const t = useTranslations('Payment');
  const [busy, setBusy] = useState(false);
  const png = qr.imageUrlPng ?? qr.imageUrlSvg;
  if (!png) return null;

  async function save(url: string) {
    setBusy(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const blobUrl = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `promptpay-${orderNo}.png`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 md:hidden">
      <Button
        block
        loading={busy}
        icon={<Download aria-hidden strokeWidth={1.8} className="size-4" />}
        onClick={() => void save(png)}
      >
        {t('qr.save')}
      </Button>
      <p className="text-xs text-muted">{t('qr.saveHint')}</p>
    </div>
  );
}
