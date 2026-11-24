'use client';

import {
  type AuthLinkInvalidDetails,
  ErrorCode,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RESET_TTL_MINUTES,
} from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { Link, useRouter } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { postAuthLocale } from '@/lib/auth/next-path';
import { resetPassword } from '@/lib/auth/session';
import { useErrorText } from '@/lib/errors';
import { useFieldErrorText, zodFormResolver } from '@/lib/form/field-messages';
import { resetPasswordFormSchema, type ResetPasswordFormValues } from '@/lib/form/schemas';
import { routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';

/**
 * /reset-password?token=… (M5.2): the new password twice. Every other device is signed out, this
 * one is signed in and goes home. A used or expired link offers a new one (/forgot-password).
 */
export function ResetPasswordForm() {
  const t = useTranslations('Auth');
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const toast = useToast();
  const router = useRouter();
  const locale = useLocale();
  const token = useSearchParams().get('token') ?? '';
  const [formError, setFormError] = useState<string | null>(null);
  const [linkProblem, setLinkProblem] = useState<AuthLinkInvalidDetails | null>(
    token ? null : { reason: 'unknown' },
  );
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues, unknown, z.output<typeof resetPasswordFormSchema>>({
    resolver: zodFormResolver(resetPasswordFormSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      const result = await resetPassword({ token, password });
      toast(t('resetDone'), { tone: 'success' });
      router.replace(routes.home, { locale: postAuthLocale(result.user.locale, locale) });
    } catch (error) {
      if (isApiRequestError(error, ErrorCode.AUTH_LINK_INVALID)) {
        setLinkProblem(
          (error.details as AuthLinkInvalidDetails | undefined) ?? { reason: 'unknown' },
        );
      } else {
        setFormError(errorText(error));
      }
    }
  });

  if (linkProblem) {
    const title =
      linkProblem.reason === 'expired'
        ? t('linkExpiredTitle')
        : linkProblem.reason === 'used'
          ? t('linkUsedTitle')
          : t('linkUnknownTitle');
    const body =
      linkProblem.reason === 'expired'
        ? t('resetExpiredBody', { minutes: PASSWORD_RESET_TTL_MINUTES })
        : linkProblem.reason === 'used'
          ? t('resetUsedBody')
          : t('linkUnknownBody');
    return (
      <AuthCard title={title} lead="" footer={null}>
        <div className="flex flex-col gap-5">
          <p className="text-base text-ink">{body}</p>
          <Link
            href={{
              pathname: routes.forgotPassword,
              query: linkProblem.email ? { email: linkProblem.email } : undefined,
            }}
            className={buttonClasses({ block: true })}
          >
            {t('requestNewLink')}
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t('resetTitle')} lead={t('resetLead')} footer={null}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={formError} />
        <Field
          label={t('newPassword')}
          hint={t('passwordHint', { min: PASSWORD_MIN_LENGTH })}
          error={fieldError(errors.password)}
          required
        >
          {(props) => (
            <Input
              {...props}
              {...register('password')}
              type="password"
              autoComplete="new-password"
            />
          )}
        </Field>
        <Field label={t('confirmNewPassword')} error={fieldError(errors.confirmPassword)} required>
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
          {t('resetSubmit')}
        </Button>
      </form>
    </AuthCard>
  );
}
