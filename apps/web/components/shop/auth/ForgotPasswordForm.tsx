'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { Link } from '@/i18n/navigation';
import { forgotPassword } from '@/lib/auth/session';
import { useErrorText } from '@/lib/errors';
import { useFieldErrorText, zodFormResolver } from '@/lib/form/field-messages';
import { forgotPasswordFormSchema, type ForgotPasswordFormValues } from '@/lib/form/schemas';
import { routes } from '@/lib/routes';
import { AuthCard } from './AuthCard';
import { EmailSentCard } from './EmailSentCard';

/**
 * /forgot-password (M5.2): one email field. The answer is the same whether or not the address has
 * an account ("if an account uses …"), so the page never tells who is registered.
 */
export function ForgotPasswordForm() {
  const t = useTranslations('Auth');
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const initialEmail = useSearchParams().get('email') ?? '';
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues, unknown, z.output<typeof forgotPasswordFormSchema>>({
    resolver: zodFormResolver(forgotPasswordFormSchema),
    defaultValues: { email: initialEmail },
  });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      setSentTo((await forgotPassword(email)).email);
    } catch (error) {
      setFormError(errorText(error));
    }
  });

  const footer = (
    <Link
      href={routes.login}
      className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4"
    >
      {t('backToLogin')}
    </Link>
  );

  if (sentTo) {
    return (
      <AuthCard title={t('checkTitle')} lead="" footer={footer}>
        <EmailSentCard kind="reset" email={sentTo} onResend={() => forgotPassword(sentTo)} />
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t('forgotTitle')} lead={t('forgotLead')} footer={footer}>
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
        <Button type="submit" block loading={isSubmitting} className="mt-2">
          {t('forgotSubmit')}
        </Button>
      </form>
    </AuthCard>
  );
}
