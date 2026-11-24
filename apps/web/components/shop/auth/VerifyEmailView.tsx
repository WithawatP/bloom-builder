'use client';

import {
  type AuthLinkInvalidDetails,
  EMAIL_VERIFY_TTL_HOURS,
  ErrorCode,
  type VerifyEmailResponse,
} from '@bloom-builder/shared';
import { CircleCheck, CircleAlert, Clock } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { FormAlert } from '@/components/ui/FormAlert';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiRequestError } from '@/lib/api';
import { postAuthLocale, safeNextPath } from '@/lib/auth/next-path';
import { restorePendingBouquet } from '@/lib/auth/pending-bouquet';
import { resendVerification, verifyEmail } from '@/lib/auth/session';
import { useErrorText } from '@/lib/errors';
import { routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';
import { continueKind } from './continue-target';

/** How long the success screen stays before carrying on to what the sign-up was doing. */
const AUTO_CONTINUE_MS = 2500;

/**
 * One request per token, even when React runs the effect twice (development Strict Mode) — the
 * link works once, so a second call would answer "already used".
 */
const pending = new Map<string, Promise<VerifyEmailResponse>>();
function verifyOnce(token: string): Promise<VerifyEmailResponse> {
  let request = pending.get(token);
  if (!request) {
    request = verifyEmail(token);
    pending.set(token, request);
  }
  return request;
}

type State =
  | { status: 'loading' }
  | { status: 'done'; result: VerifyEmailResponse; next: string | null }
  | { status: 'failed'; error: unknown };

function linkDetails(error: unknown): AuthLinkInvalidDetails | null {
  if (!(error instanceof ApiRequestError) || error.code !== ErrorCode.AUTH_LINK_INVALID)
    return null;
  return (error.details as AuthLinkInvalidDetails | undefined) ?? { reason: 'unknown' };
}

function StatusIcon({ tone }: { tone: 'ok' | 'wait' | 'bad' }) {
  const Icon = tone === 'ok' ? CircleCheck : tone === 'wait' ? Clock : CircleAlert;
  return (
    <span
      aria-hidden
      className={
        tone === 'bad'
          ? 'grid size-14 place-items-center rounded-full bg-cloud-2 text-danger'
          : 'grid size-14 place-items-center rounded-full bg-cloud-2 text-olive-text'
      }
    >
      <Icon strokeWidth={1.8} className="size-7" />
    </span>
  );
}

/**
 * /verify-email?token=… (M5.2), the link in the confirmation email: confirms the address and signs
 * in, puts the guest's bouquet back (it may be another tab or browser), then carries on with what
 * the sign-up was doing (`next`, e.g. the builder's "Order" → checkout). Expired / used / broken
 * links explain themselves; an expired one can send a new link.
 */
export function VerifyEmailView() {
  const t = useTranslations('Auth');
  const errorText = useErrorText();
  const locale = useLocale();
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<State>(() =>
    token
      ? { status: 'loading' }
      : {
          status: 'failed',
          error: new ApiRequestError(ErrorCode.AUTH_LINK_INVALID, '', 400, { reason: 'unknown' }),
        },
  );
  const [resend, setResend] = useState<{ sending: boolean; error: string | null }>({
    sending: false,
    error: null,
  });

  useEffect(() => {
    let active = true;
    if (!token) return;
    verifyOnce(token).then(
      (result) => {
        restorePendingBouquet(result.bouquet);
        if (active) setState({ status: 'done', result, next: safeNextPath(result.next) });
      },
      (error: unknown) => {
        if (active) setState({ status: 'failed', error });
      },
    );
    return () => {
      active = false;
    };
  }, [token]);

  const done = state.status === 'done' ? state : null;
  const target = done ? (done.next ?? routes.home) : null;
  const targetLocale = done ? postAuthLocale(done.result.user.locale, locale) : undefined;
  useEffect(() => {
    if (!target || !done?.next) return;
    const timer = window.setTimeout(
      () => router.replace(target, { locale: targetLocale }),
      AUTO_CONTINUE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [target, targetLocale, done?.next, router]);

  if (state.status === 'loading') {
    return (
      <AuthCard title={t('verifying')} lead="" footer={null}>
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-12 w-full" />
        </div>
      </AuthCard>
    );
  }

  if (state.status === 'done') {
    const kind = continueKind(state.next);
    return (
      <AuthCard title={t('verifiedTitle')} lead="" footer={null}>
        <div className="flex flex-col gap-5" data-testid="email-verified">
          <StatusIcon tone="ok" />
          <p className="text-base text-ink">
            {t('verifiedBody', { name: state.result.user.name })}
          </p>
          <Link
            href={target ?? routes.home}
            locale={targetLocale}
            className={buttonClasses({ block: true })}
          >
            {t(`continueTo.${kind}`)}
          </Link>
          {state.next && (
            <p className="text-center text-sm text-muted" role="status">
              {t('autoContinue')}
            </p>
          )}
        </div>
      </AuthCard>
    );
  }

  const details = linkDetails(state.error);
  if (details?.reason === 'expired') {
    const email = details.email;
    return (
      <AuthCard title={t('linkExpiredTitle')} lead="" footer={null}>
        <div className="flex flex-col gap-5">
          <StatusIcon tone="wait" />
          {email ? (
            <>
              <p className="text-base text-ink">
                {t('linkExpiredBody', { hours: EMAIL_VERIFY_TTL_HOURS, email })}
              </p>
              <FormAlert message={resend.error} />
              <Button
                block
                loading={resend.sending}
                onClick={async () => {
                  setResend({ sending: true, error: null });
                  try {
                    await resendVerification({ email });
                    router.push({ pathname: routes.checkEmail, query: { email } });
                  } catch (err) {
                    setResend({ sending: false, error: errorText(err) });
                  }
                }}
              >
                {t('resendLink')}
              </Button>
            </>
          ) : (
            <Link href={routes.login} className={buttonClasses({ block: true })}>
              {t('toLogin')}
            </Link>
          )}
        </div>
      </AuthCard>
    );
  }

  const used = details?.reason === 'used';
  return (
    <AuthCard title={used ? t('linkUsedTitle') : t('linkUnknownTitle')} lead="" footer={null}>
      <div className="flex flex-col gap-5">
        <StatusIcon tone={used ? 'ok' : 'bad'} />
        <p className="text-base text-ink">
          {used ? t('linkUsedBody') : details ? t('linkUnknownBody') : errorText(state.error)}
        </p>
        <Link href={routes.login} className={buttonClasses({ block: true })}>
          {t('toLogin')}
        </Link>
      </div>
    </AuthCard>
  );
}
