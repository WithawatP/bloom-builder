'use client';

import { emailSchema } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { safeNextPath } from '@/lib/auth/next-path';
import { readPendingBouquet } from '@/lib/auth/pending-bouquet';
import { resendVerification } from '@/lib/auth/session';
import { routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';
import { EmailSentCard } from './EmailSentCard';
import { continueKind } from './continue-target';

const linkClass =
  'inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4';

/**
 * /check-email?email=…&next=… (M5.2): after signing up, or asking for a new link from the login
 * page. No session yet; "send again" carries the same `next` and the bouquet in this tab.
 */
export function CheckEmail() {
  const t = useTranslations('Auth');
  const params = useSearchParams();
  const parsed = emailSchema.safeParse(params.get('email') ?? '');
  const email = parsed.success ? parsed.data : '';
  const next = safeNextPath(params.get('next'));
  const query = next ? { next } : undefined;

  return (
    <AuthCard
      title={t('checkTitle')}
      lead=""
      footer={
        <span className="flex flex-wrap items-center justify-center gap-x-4">
          <Link href={{ pathname: routes.register, query }} className={linkClass}>
            {t('otherEmail')}
          </Link>
          <Link href={{ pathname: routes.login, query }} className={linkClass}>
            {t('backToLogin')}
          </Link>
        </span>
      }
    >
      <EmailSentCard
        kind="verify"
        email={email}
        continueNote={continueKind(next) !== 'home' && continueKind(next) !== 'other'}
        onResend={() =>
          resendVerification({
            email,
            next: next ?? undefined,
            bouquet: next?.startsWith(routes.builder) ? readPendingBouquet() : undefined,
          })
        }
      />
    </AuthCard>
  );
}
