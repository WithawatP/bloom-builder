'use client';

import {
  EMAIL_VERIFY_TTL_HOURS,
  PASSWORD_RESET_TTL_MINUTES,
  RATE_LIMITS,
} from '@bloom-builder/shared';
import { MailCheck, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { FormAlert } from '@/components/ui/FormAlert';
import { useToast } from '@/components/ui/Toast';
import { retryAfterSeconds, useErrorText } from '@/lib/errors';

const COOLDOWN_SECONDS = RATE_LIMITS.emailCooldown.windowSeconds;

/** Seconds left until `until` (a timestamp), ticking every second; 0 when passed. */
function useSecondsLeft(until: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/**
 * "Check your email" (M5.2): which address the link went to, a spam note (the shop sends from a
 * Gmail address without its own domain, so mail can land in spam), and "send again" — disabled for
 * the api's one-email-a-minute cooldown, or for as long as a 429 says.
 */
export function EmailSentCard({
  kind,
  email,
  continueNote = false,
  onResend,
  footer,
}: {
  kind: 'verify' | 'reset';
  email: string;
  /** Mentions coming back to the bouquet (a sign-up from the guest builder). */
  continueNote?: boolean;
  onResend: () => Promise<unknown>;
  footer?: ReactNode;
}) {
  const t = useTranslations('Auth');
  const toast = useToast();
  const errorText = useErrorText();
  // The email was just sent: the api allows the next one after the cooldown.
  const [until, setUntil] = useState(() => Date.now() + COOLDOWN_SECONDS * 1000);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = useSecondsLeft(until);

  async function resend() {
    setError(null);
    setSending(true);
    try {
      await onResend();
      toast(t('resent'), { tone: 'success' });
      setUntil(Date.now() + COOLDOWN_SECONDS * 1000);
    } catch (err) {
      const wait = retryAfterSeconds(err);
      if (wait) setUntil(Date.now() + wait * 1000);
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  const bold = (chunks: ReactNode) => <strong className="font-medium break-all">{chunks}</strong>;
  return (
    <div className="flex flex-col gap-5" data-testid="email-sent">
      <span
        aria-hidden
        className="grid size-14 place-items-center rounded-full bg-cloud-2 text-olive-text"
      >
        <MailCheck strokeWidth={1.8} className="size-7" />
      </span>
      <p className="text-base leading-relaxed text-ink">
        {kind === 'verify'
          ? t.rich('checkBody', { email, hours: EMAIL_VERIFY_TTL_HOURS, b: bold })
          : t.rich('forgotSentBody', { email, minutes: PASSWORD_RESET_TTL_MINUTES, b: bold })}
      </p>
      {continueNote && <p className="text-sm text-muted">{t('checkContinue')}</p>}
      <div className="rounded-field bg-cloud-2 px-4 py-3">
        <p className="text-sm font-medium text-ink">{t('spamTitle')}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{t('spamBody')}</p>
      </div>
      <FormAlert message={error} />
      <Button
        variant="secondary"
        block
        loading={sending}
        disabled={left > 0}
        onClick={() => void resend()}
        icon={<RotateCw aria-hidden strokeWidth={1.8} className="size-4" />}
      >
        {left > 0 ? t('resendIn', { seconds: left }) : t('resend')}
      </Button>
      {footer}
    </div>
  );
}
