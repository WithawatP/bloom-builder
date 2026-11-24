'use client';

import { ErrorCode } from '@bloom-builder/shared';
import { MailQuestionMark } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { Link, useRouter } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { inviteTokenFromNext, readPendingBouquet } from '@/lib/auth/pending-bouquet';
import { login, resendVerification } from '@/lib/auth/session';
import { useErrorText } from '@/lib/errors';
import { useFieldErrorText, zodFormResolver } from '@/lib/form/field-messages';
import { loginFormSchema, type LoginFormValues } from '@/lib/form/schemas';
import { routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';
import { useAuthRedirect } from './use-auth-redirect';

const linkClass =
  'inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4';

/**
 * (M5.2) The right password for an account whose email was never confirmed: say so and offer a
 * new link (carrying `next` and this tab's bouquet), instead of signing in.
 */
function NotVerified({ email, next }: { email: string; next: string | null }) {
  const t = useTranslations('Auth');
  const errorText = useErrorText();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resend() {
    setSending(true);
    setError(null);
    try {
      await resendVerification({
        email,
        next: next ?? undefined,
        bouquet: next?.startsWith(routes.builder) ? readPendingBouquet() : undefined,
      });
      router.push({
        pathname: routes.checkEmail,
        query: next ? { email, next } : { email },
      });
    } catch (err) {
      setError(errorText(err));
      setSending(false);
    }
  }

  return (
    <div role="alert" className="flex flex-col gap-3 rounded-field bg-cloud-2 px-4 py-4">
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <MailQuestionMark aria-hidden strokeWidth={1.8} className="size-5 shrink-0 text-danger" />
        {t('notVerifiedTitle')}
      </p>
      <p className="text-sm leading-relaxed text-muted">{t('notVerifiedBody', { email })}</p>
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button variant="secondary" size="sm" loading={sending} onClick={() => void resend()}>
        {t('resendLink')}
      </Button>
    </div>
  );
}

export function LoginForm() {
  const t = useTranslations('Auth');
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const toast = useToast();
  const next = useAuthRedirect();
  const params = useSearchParams();
  const [formError, setFormError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues, unknown, z.output<typeof loginFormSchema>>({
    resolver: zodFormResolver(loginFormSchema),
    defaultValues: { email: params.get('email') ?? '', password: '' },
  });

  const watchedEmail = (useWatch({ control, name: 'email' }) ?? '').trim();

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setUnverified(null);
    try {
      // Signing in from an invitation link confirms the email too (M5.2).
      const result = await login({ ...values, inviteToken: inviteTokenFromNext(next) });
      toast(t('welcome', { name: result.user.name }), { tone: 'success' });
      // useAuthRedirect navigates once the session is set.
    } catch (error) {
      if (isApiRequestError(error, ErrorCode.EMAIL_NOT_VERIFIED)) {
        const email = (error.details as { email?: string } | undefined)?.email;
        setUnverified(email ?? values.email);
      } else {
        setFormError(errorText(error));
      }
    }
  });

  return (
    <AuthCard
      title={t('loginTitle')}
      lead={t('loginLead')}
      footer={
        <>
          {t('noAccount')}{' '}
          <Link
            href={{ pathname: routes.register, query: next ? { next } : undefined }}
            className={linkClass}
          >
            {t('toRegister')}
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={formError} />
        {unverified && <NotVerified email={unverified} next={next} />}
        <Field label={t('email')} error={fieldError(errors.email)} required>
          {(props) => (
            <Input
              {...props}
              {...register('email')}
              type="email"
              inputMode="email"
              autoComplete="email"
            />
          )}
        </Field>
        <Field label={t('password')} error={fieldError(errors.password)} required>
          {(props) => (
            <Input
              {...props}
              {...register('password')}
              type="password"
              autoComplete="current-password"
            />
          )}
        </Field>
        <Link
          href={{
            pathname: routes.forgotPassword,
            query: watchedEmail ? { email: watchedEmail } : undefined,
          }}
          className="-mt-2 inline-flex min-h-11 w-fit items-center text-sm text-muted underline underline-offset-4 hover:text-ink"
        >
          {t('forgotLink')}
        </Link>
        <Button type="submit" block loading={isSubmitting}>
          {t('submitLogin')}
        </Button>
      </form>
    </AuthCard>
  );
}
