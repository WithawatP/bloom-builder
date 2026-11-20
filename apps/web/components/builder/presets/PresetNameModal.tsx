'use client';

import { PRESET_NAME_MAX } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

/**
 * Name a bouquet: saving a new preset or renaming one. Checks the same rule as the api (1–40
 * characters after trimming) before sending; `error` shows what the request returned.
 */
export function PresetNameModal({
  open,
  title,
  description,
  initialName,
  submitLabel,
  pending,
  error,
  onSubmit,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  initialName: string;
  submitLabel: string;
  pending: boolean;
  /** Translated request error, if the last submit failed. */
  error: string | null;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const tCommon = useTranslations('Common');
  const formId = 'preset-name-form';
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      dismissible={!pending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      {/* Remounted on every open, so the field starts from `initialName` each time. */}
      <NameForm
        key={open ? `open:${initialName}` : 'closed'}
        formId={formId}
        initialName={initialName}
        error={error}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}

function NameForm({
  formId,
  initialName,
  error,
  onSubmit,
}: {
  formId: string;
  initialName: string;
  error: string | null;
  onSubmit: (name: string) => void;
}) {
  const t = useTranslations('Presets');
  const [name, setName] = useState(initialName);
  const [touched, setTouched] = useState(false);

  const trimmed = name.trim();
  const fieldError =
    trimmed.length === 0
      ? t('nameRequired')
      : trimmed.length > PRESET_NAME_MAX
        ? t('nameTooLong', { max: PRESET_NAME_MAX })
        : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!fieldError) onSubmit(trimmed);
  }

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
      {error && <FormAlert message={error} />}
      <Field
        label={t('nameLabel')}
        hint={t('nameHint', { max: PRESET_NAME_MAX })}
        error={touched && fieldError ? fieldError : undefined}
        required
      >
        {(props) => (
          <Input
            {...props}
            value={name}
            maxLength={PRESET_NAME_MAX + 10}
            autoComplete="off"
            autoFocus
            onChange={(event) => setName(event.target.value)}
            onBlur={() => setTouched(true)}
          />
        )}
      </Field>
    </form>
  );
}
