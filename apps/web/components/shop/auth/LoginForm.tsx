'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { Link } from '@/i18n/navigation';
import { login } from '@/lib/auth/session';
import { useErrorText } from '@/lib/errors';
import { useFieldErrorText, zodFormResolver } from '@/lib/form/field-messages';
import { loginFormSchema, type LoginFormValues } from '@/lib/form/schemas';
import { routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';
import { useAuthRedirect } from './use-auth-redirect';

export function LoginForm() {
  const t = useTranslations('Auth');
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const toast = useToast();
  const next = useAuthRedirect();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues, unknown, z.output<typeof loginFormSchema>>({
    resolver: zodFormResolver(loginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await login(values);
      toast(t('welcome', { name: result.user.name }), { tone: 'success' });
      // useAuthRedirect navigates once the session is set.
    } catch (error) {
      setFormError(errorText(error));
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
            className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4"
          >
            {t('toRegister')}
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={formError} />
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
        <Button type="submit" block loading={isSubmitting} className="mt-2">
          {t('submitLogin')}
        </Button>
      </form>
    </AuthCard>
  );
}
