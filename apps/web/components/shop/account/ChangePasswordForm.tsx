'use client';

import { PASSWORD_MIN_LENGTH } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { useToast } from '@/components/ui/Toast';
import { useErrorText } from '@/lib/errors';
import {
  applyServerFieldError,
  useFieldErrorText,
  zodFormResolver,
} from '@/lib/form/field-messages';
import {
  changePasswordFormSchema,
  type ChangePasswordFormValues,
  toChangePasswordRequest,
} from '@/lib/form/schemas';
import { useChangePassword } from '@/lib/queries/account';

const EMPTY: ChangePasswordFormValues = {
  currentPassword: '',
  newPassword: '',
  confirmNewPassword: '',
};

export function ChangePasswordForm() {
  const t = useTranslations('Profile');
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const toast = useToast();
  const changePassword = useChangePassword();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordFormValues, unknown, z.output<typeof changePasswordFormSchema>>({
    resolver: zodFormResolver(changePasswordFormSchema),
    defaultValues: EMPTY,
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await changePassword.mutateAsync(toChangePasswordRequest(values));
      reset(EMPTY);
      toast(t('passwordChanged'), { tone: 'success' });
    } catch (error) {
      const onField = applyServerFieldError(error, setError, {
        AUTH_CURRENT_PASSWORD_INCORRECT: 'currentPassword',
      });
      if (!onField) setFormError(errorText(error));
    }
  });

  return (
    <Panel aria-labelledby="password-heading">
      <h2 id="password-heading" className="text-h2-sm font-medium md:text-xl">
        {t('passwordHeading')}
      </h2>
      <p className="mt-1 mb-5 text-sm text-muted">{t('passwordLead')}</p>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={formError} />
        {/* Lets password managers attach the new password to the right account. */}
        <input type="text" name="username" autoComplete="username" hidden readOnly />
        <Field label={t('currentPassword')} error={fieldError(errors.currentPassword)} required>
          {(props) => (
            <Input
              {...props}
              {...register('currentPassword')}
              type="password"
              autoComplete="current-password"
            />
          )}
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label={t('newPassword')}
            hint={t('passwordHint', { min: PASSWORD_MIN_LENGTH })}
            error={fieldError(errors.newPassword)}
            required
          >
            {(props) => (
              <Input
                {...props}
                {...register('newPassword')}
                type="password"
                autoComplete="new-password"
              />
            )}
          </Field>
          <Field
            label={t('confirmNewPassword')}
            error={fieldError(errors.confirmNewPassword)}
            required
          >
            {(props) => (
              <Input
                {...props}
                {...register('confirmNewPassword')}
                type="password"
                autoComplete="new-password"
              />
            )}
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="secondary" loading={changePassword.isPending}>
            {t('changePassword')}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
