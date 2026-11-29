'use client';

import { ADMIN_INVITE_TTL_DAYS, emailSchema, LOCALES, type Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Select } from '@/components/ui/Dropdown';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useErrorText } from '@/lib/errors';
import { useInviteAdmin } from '@/lib/queries/admin';

export function InviteModal({ onClose, open = true }: { onClose: () => void; open?: boolean }) {
  const t = useTranslations('Admin.team');
  const tLanguage = useTranslations('Language');
  const tCommon = useTranslations('Common');
  const toast = useToast();
  const errorText = useErrorText();
  const invite = useInviteAdmin();
  const [email, setEmail] = useState('');
  const [language, setLanguage] = useState<Locale>(useLocale() as Locale);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setFieldError(t('emailInvalid'));
      return;
    }
    setFieldError(null);
    try {
      await invite.mutateAsync({ email: parsed.data, locale: language });
      toast(t('invited', { email: parsed.data }), { tone: 'success' });
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('inviteTitle')}
      description={t('inviteBody', { days: ADMIN_INVITE_TTL_DAYS })}
      size="sm"
      dismissible={!invite.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={invite.isPending}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form="invite-admin" loading={invite.isPending}>
            {t('inviteSend')}
          </Button>
        </>
      }
    >
      <form id="invite-admin" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t('inviteEmail')} error={fieldError ?? undefined} required>
          {(f) => (
            <Input
              {...f}
              type="email"
              inputMode="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('inviteLanguage')}>
          {(f) => (
            <Select
              {...f}
              value={language}
              onChange={(value) => setLanguage(value as Locale)}
              options={LOCALES.map((option) => ({
                value: option,
                label: tLanguage(`name.${option}`),
              }))}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
