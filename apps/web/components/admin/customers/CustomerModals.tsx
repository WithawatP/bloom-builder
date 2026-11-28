'use client';

import {
  type AdminCustomer,
  ErrorCode,
  openOrdersDetailsSchema,
  phoneSchema,
  userNameSchema,
} from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useRouter } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useDeleteCustomer, useUpdateCustomer } from '@/lib/queries/admin';
import { adminRoutes } from '@/lib/routes';

export function EditModal({
  customer,
  onClose,
  open = true,
}: {
  customer: AdminCustomer;
  onClose: () => void;
  open?: boolean;
}) {
  const t = useTranslations('Admin.customerDetail');
  const toast = useToast();
  const errorText = useErrorText();
  const update = useUpdateCustomer(customer.id);
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? '');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'phone', string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const digits = phone.replace(/\D/g, '');
    const next: typeof errors = {};
    if (!userNameSchema.safeParse(name).success) next.name = t('nameInvalid');
    if (digits && !phoneSchema.safeParse(digits).success) next.phone = t('phoneInvalid');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    try {
      await update.mutateAsync({ name: name.trim(), phone: digits || null });
      toast(t('saved'));
      onClose();
    } catch (err) {
      setFormError(errorText(err));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('editTitle')}
      size="sm"
      dismissible={!update.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={update.isPending}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="customer-form" loading={update.isPending}>
            {t('save')}
          </Button>
        </>
      }
    >
      <form id="customer-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t('name')} error={errors.name} required>
          {(f) => <Input {...f} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t('phone')} hint={t('phoneHint')} error={errors.phone}>
          {(f) => (
            <Input
              {...f}
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          )}
        </Field>
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
      </form>
    </Modal>
  );
}

/**
 * Owner only (M5.2). Says exactly what goes and what stays, and asks for the account's email
 * typed out before the button works.
 */
export function DeleteModal({
  customer,
  onClose,
  open = true,
}: {
  customer: AdminCustomer;
  onClose: () => void;
  open?: boolean;
}) {
  const t = useTranslations('Admin.customerDetail');
  const toast = useToast();
  const errorText = useErrorText();
  const router = useRouter();
  const remove = useDeleteCustomer(customer.id);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === customer.email.toLowerCase();
  const kept = customer.orders.length;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!matches) return;
    setError(null);
    try {
      const { ordersKept } = await remove.mutateAsync();
      toast(t('deleted', { count: ordersKept }), { tone: 'success' });
      router.replace(adminRoutes.customers);
    } catch (err) {
      const open = isApiRequestError(err, ErrorCode.ACCOUNT_HAS_OPEN_ORDERS)
        ? openOrdersDetailsSchema.safeParse(err.details)
        : null;
      setError(
        open?.success
          ? t('deleteBlocked', { orders: open.data.orders.map((o) => o.orderNo).join(', ') })
          : errorText(err),
      );
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('deleteTitle', { name: customer.name })}
      size="sm"
      dismissible={!remove.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={remove.isPending}>
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            form="delete-customer-form"
            variant="danger"
            disabled={!matches}
            loading={remove.isPending}
          >
            {t('deleteConfirm')}
          </Button>
        </>
      }
    >
      <form
        id="delete-customer-form"
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-4 text-sm"
      >
        <div className="flex flex-col gap-1.5">
          <p className="font-medium">{t('deleteGoes')}</p>
          <ul className="list-disc pl-5 text-muted">
            <li>{t('deleteProfile')}</li>
            <li>{t('deleteAddresses', { count: customer.addresses.length })}</li>
            <li>{t('deletePresets', { count: customer.presets.length })}</li>
            <li>{t('deleteSessions')}</li>
          </ul>
        </div>
        <p className={kept ? 'rounded-card bg-cloud-2 p-3' : 'text-muted'}>
          {kept ? t('deleteKeepsOrders', { count: kept }) : t('deleteNoOrders')}
        </p>
        <p className="font-medium text-danger">{t('deleteForever')}</p>
        <Field label={t('deleteTypeEmail', { email: customer.email })}>
          {(f) => (
            <Input
              {...f}
              type="email"
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
