'use client';

import {
  ErrorCode,
  type InviteInfo,
  type InviteInvalidReason,
  type Locale,
  PASSWORD_MIN_LENGTH,
} from '@bloom-builder/shared';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { Link, useRouter } from '@/i18n/navigation';
import { apiFetch, isApiRequestError } from '@/lib/api';
import { acceptInvite, logout, registerByInvite } from '@/lib/auth/session';
import { useSession } from '@/lib/auth/use-session';
import { useErrorText } from '@/lib/errors';
import { useFieldErrorText, zodFormResolver } from '@/lib/form/field-messages';
import { formatDateTime } from '@/lib/format-date';
import {
  inviteRegisterFormSchema,
  type InviteRegisterFormValues,
  toInviteRegisterRequest,
} from '@/lib/form/schemas';
import { adminRoutes, routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';
import { PageTitle } from '@/components/ui/Heading';

function invalidReason(error: unknown): InviteInvalidReason | null {
  if (!isApiRequestError(error, ErrorCode.INVITE_INVALID)) return null;
  return (error.details as { reason?: InviteInvalidReason } | undefined)?.reason ?? 'unknown';
}

/** A new account through the link: the invitation's email is fixed and counts as confirmed. */
function NewAdminForm({ token, info }: { token: string; info: InviteInfo }) {
  const t = useTranslations('Invite');
  const tAuth = useTranslations('Auth');
  const locale = useLocale() as Locale;
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const toast = useToast();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<InviteRegisterFormValues, unknown, z.output<typeof inviteRegisterFormSchema>>({
    resolver: zodFormResolver(inviteRegisterFormSchema),
    defaultValues: { name: '', phone: '', password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await registerByInvite(toInviteRegisterRequest(values, token, locale));
      toast(t('accepted'), { tone: 'success' });
      router.replace(adminRoutes.dashboard);
    } catch (error) {
      setFormError(errorText(error));
    }
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <h2 className="text-base font-medium text-ink">{t('newAccount')}</h2>
      <FormAlert message={formError} />
      <Field label={tAuth('email')} hint={t('emailLocked')}>
        {(props) => <Input {...props} value={info.email} readOnly autoComplete="email" />}
      </Field>
      <Field label={tAuth('name')} error={fieldError(errors.name)} required>
        {(props) => <Input {...props} {...register('name')} autoComplete="name" />}
      </Field>
      <Field label={tAuth('phone')} hint={tAuth('phoneHint')} error={fieldError(errors.phone)}>
        {(props) => (
          <Input {...props} {...register('phone')} type="tel" inputMode="tel" autoComplete="tel" />
        )}
      </Field>
      <Field
        label={tAuth('password')}
        hint={tAuth('passwordHint', { min: PASSWORD_MIN_LENGTH })}
        error={fieldError(errors.password)}
        required
      >
        {(props) => (
          <Input {...props} {...register('password')} type="password" autoComplete="new-password" />
        )}
      </Field>
      <Field label={tAuth('confirmPassword')} error={fieldError(errors.confirmPassword)} required>
        {(props) => (
          <Input
            {...props}
            {...register('confirmPassword')}
            type="password"
            autoComplete="new-password"
          />
        )}
      </Field>
      <Button type="submit" block loading={isSubmitting} className="mt-2">
        {t('submitRegister')}
      </Button>
    </form>
  );
}

function Notice({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-field bg-cloud-2 px-4 py-4">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="text-sm leading-relaxed text-muted">{body}</p>
      {children}
    </div>
  );
}

/**
 * /invite?token=… (M5.2), the link in a back-office invitation. No account for the email → sign up
 * here (email fixed). An account exists → sign in with that email (the login carries the token,
 * which also confirms an unconfirmed email) and accept. Signed in as someone else → sign out first.
 */
export function InviteView() {
  const t = useTranslations('Invite');
  const tAuth = useTranslations('Auth');
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const toast = useToast();
  const router = useRouter();
  const session = useSession();
  const token = useSearchParams().get('token') ?? '';
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const invite = useQuery({
    queryKey: ['invite', token],
    queryFn: () =>
      apiFetch<InviteInfo>('/auth/invites/inspect', { method: 'POST', json: { token } }),
    enabled: token !== '',
    retry: false,
    staleTime: Infinity,
  });

  const reason = token === '' ? 'unknown' : invalidReason(invite.error);
  if (reason) {
    return (
      <AuthCard title={t(`invalid.${reason}`)} lead="" footer={null}>
        <div className="flex flex-col gap-5">
          <p className="text-base text-ink">{t(`invalidBody.${reason}`)}</p>
          <Link
            href={reason === 'used' ? adminRoutes.dashboard : routes.home}
            className={buttonClasses({ block: true, variant: 'secondary' })}
          >
            {reason === 'used' ? t('toAdmin') : tAuth('continueTo.home')}
          </Link>
        </div>
      </AuthCard>
    );
  }

  if (invite.error) {
    return (
      <AuthCard title={t('title')} lead="" footer={null}>
        <FormAlert message={errorText(invite.error)} />
      </AuthCard>
    );
  }

  const info = invite.data;
  if (!info || session.status === 'loading') {
    return (
      <AuthCard title={t('checking')} lead="" footer={null}>
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-12 w-full" />
        </div>
      </AuthCard>
    );
  }

  const bold = (chunks: ReactNode) => <strong className="font-medium break-all">{chunks}</strong>;
  const lead = t.rich('lead', {
    inviter: info.invitedByName,
    email: info.email,
    date: formatDateTime(info.expiresAt, locale),
    b: bold,
  });
  const here = `${routes.invite}?token=${encodeURIComponent(token)}`;
  const user = session.user;
  const signedInAsInvitee = user?.email === info.email;

  let body: ReactNode;
  if (user && !signedInAsInvitee) {
    body = (
      <Notice
        title={t('mismatchTitle')}
        body={t('mismatchBody', { current: user.email, email: info.email })}
      >
        <Button variant="secondary" size="sm" onClick={() => void logout()}>
          {t('signOut')}
        </Button>
      </Notice>
    );
  } else if (user && signedInAsInvitee) {
    body = (
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-muted">
          {t('acceptBody', { email: user.email })}
        </p>
        <FormAlert message={acceptError} />
        <Button
          block
          loading={accepting}
          onClick={async () => {
            setAccepting(true);
            setAcceptError(null);
            try {
              await acceptInvite(token);
              toast(t('accepted'), { tone: 'success' });
              router.replace(adminRoutes.dashboard);
            } catch (err) {
              setAcceptError(errorText(err));
              setAccepting(false);
            }
          }}
        >
          {t('accept')}
        </Button>
      </div>
    );
  } else if (info.accountExists) {
    body = (
      <Notice title={t('existingTitle')} body={t('existingBody', { email: info.email })}>
        <Link
          href={{ pathname: routes.login, query: { next: here, email: info.email } }}
          className={buttonClasses({ size: 'sm' })}
        >
          {t('signIn')}
        </Link>
      </Notice>
    );
  } else {
    body = <NewAdminForm token={token} info={info} />;
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 pt-4 pb-16 md:pt-10">
      <section className="flex flex-col gap-5 rounded-card bg-cloud p-5 float-sm md:p-6">
        <span
          aria-hidden
          className="grid size-14 place-items-center rounded-full bg-cloud-2 text-olive-text"
        >
          <ShieldCheck strokeWidth={1.8} className="size-7" />
        </span>
        <div className="flex flex-col gap-2">
          <PageTitle>{t('title')}</PageTitle>
          <p className="text-sm leading-relaxed text-muted">{lead}</p>
        </div>
        {body}
      </section>
    </div>
  );
}
