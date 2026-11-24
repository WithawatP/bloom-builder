'use client';

import { MAX_PRESETS_PER_USER, PASSWORD_MIN_LENGTH } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { Link, useRouter } from '@/i18n/navigation';
import { readPendingBouquet } from '@/lib/auth/pending-bouquet';
import { register as registerAccount } from '@/lib/auth/session';
import { useErrorText } from '@/lib/errors';
import {
  applyServerFieldError,
  useFieldErrorText,
  zodFormResolver,
} from '@/lib/form/field-messages';
import { registerFormSchema, type RegisterFormValues, toRegisterRequest } from '@/lib/form/schemas';
import { routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';
import { useAuthRedirect } from './use-auth-redirect';

export function RegisterForm() {
  const t = useTranslations('Auth');
  const locale = useLocale();
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const router = useRouter();
  const next = useAuthRedirect();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues, unknown, z.output<typeof registerFormSchema>>({
    resolver: zodFormResolver(registerFormSchema),
    defaultValues: { name: '', email: '', phone: '', password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      // (M5.2) No session yet: the email link signs in and carries on with `next` — and the
      // guest's bouquet, since the link usually opens in another tab or browser.
      const { email } = await registerAccount({
        ...toRegisterRequest(values, locale),
        next: next ?? undefined,
        bouquet: next?.startsWith(routes.builder) ? readPendingBouquet() : undefined,
      });
      router.push({ pathname: routes.checkEmail, query: next ? { email, next } : { email } });
    } catch (error) {
      if (!applyServerFieldError(error, setError, { EMAIL_TAKEN: 'email' })) {
        setFormError(errorText(error));
      }
    }
  });

  return (
    <AuthCard
      title={t('registerTitle')}
      lead={t('registerLead', { max: MAX_PRESETS_PER_USER })}
      footer={
        <>
          {t('hasAccount')}{' '}
          <Link
            href={{ pathname: routes.login, query: next ? { next } : undefined }}
            className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4"
          >
            {t('toLogin')}
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={formError} />
        <Field label={t('name')} error={fieldError(errors.name)} required>
          {(props) => <Input {...props} {...register('name')} autoComplete="name" />}
        </Field>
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
        <Field label={t('phone')} hint={t('phoneHint')} error={fieldError(errors.phone)}>
          {(props) => (
            <Input
              {...props}
              {...register('phone')}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
            />
          )}
        </Field>
        <Field
          label={t('password')}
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
        <Field label={t('confirmPassword')} error={fieldError(errors.confirmPassword)} required>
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
    </AuthCard>
  );
}
