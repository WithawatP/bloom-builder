'use client';

import { PASSWORD_MIN_LENGTH } from '@bloom-builder/shared';
import { KeyRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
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
import { SectionTitle } from '@/components/ui/Heading';

const EMPTY: ChangePasswordFormValues = {
  currentPassword: '',
  newPassword: '',
  confirmNewPassword: '',
};

/**
 * Changing the password (SPEC §8 /account/profile). Tablet and desktop: a card beside the profile.
 * Phones (M4.2): one "change password" button opening the same form in a bottom sheet.
 */
export function ChangePasswordForm() {
  const t = useTranslations('Profile');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Panel aria-labelledby="password-heading" className="max-md:hidden">
        <SectionTitle id="password-heading">{t('passwordHeading')}</SectionTitle>
        <p className="mt-1 mb-5 text-sm text-muted">{t('passwordLead')}</p>
        <PasswordForm />
      </Panel>
      <Button
        variant="secondary"
        block
        aria-haspopup="dialog"
        className="md:hidden"
        icon={<KeyRound aria-hidden strokeWidth={1.8} className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t('passwordHeading')}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t('passwordHeading')}
        description={t('passwordLead')}
      >
        {/* Mounted only while open, so the page never holds two copies of the form's fields. */}
        {open && <PasswordForm block onDone={() => setOpen(false)} />}
      </Modal>
    </>
  );
}

function PasswordForm({ block = false, onDone }: { block?: boolean; onDone?: () => void }) {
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
      onDone?.();
    } catch (error) {
      const onField = applyServerFieldError(error, setError, {
        AUTH_CURRENT_PASSWORD_INCORRECT: 'currentPassword',
      });
      if (!onField) setFormError(errorText(error));
    }
  });

  return (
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
        <Button
          type="submit"
          variant={block ? 'primary' : 'secondary'}
          block={block}
          loading={changePassword.isPending}
        >
          {t('changePassword')}
        </Button>
      </div>
    </form>
  );
}
