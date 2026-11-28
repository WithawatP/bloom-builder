'use client';

import {
  type AdminCustomer,
  ErrorCode,
  type Locale,
  openOrdersDetailsSchema,
  phoneSchema,
  userNameSchema,
} from '@bloom-builder/shared';
import { Pencil, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { OrderStatusChip } from '@/components/shop/orders/order-ui';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { Link, useRouter } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { useSession } from '@/lib/auth/use-session';
import { useErrorText } from '@/lib/errors';
import { formatDateTime, formatMediumDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAdminCustomer, useDeleteCustomer, useUpdateCustomer } from '@/lib/queries/admin';
import { adminOrderPath, adminRoutes } from '@/lib/routes';
import { AdminPageHeader, AdminPanel, DataTable, DetailRow, LoadError, Td, Th } from '../ui';
import { PresetBadges } from '@/components/builder/presets/PresetBadges';
import { useLingering } from '@/lib/motion/use-lingering';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

function EditModal({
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
function DeleteModal({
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

/**
 * /admin/customers/:id (docs/SPEC.md §8): profile, addresses, orders, presets; edit name and
 * phone; disable (signed out at once, cannot sign in) or enable. An admin cannot disable themselves;
 * nobody can disable the owner (no button). The owner alone sees "delete account" (not for admins).
 */
export function CustomerDetail({ id }: { id: string }) {
  const t = useTranslations('Admin.customerDetail');
  const tProvince = useTranslations('Province');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const errorText = useErrorText();
  const { user } = useSession();
  const { data: c, error, refetch } = useAdminCustomer(id);
  const update = useUpdateCustomer(id);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const editShown = useLingering(editing);
  const deleteShown = useLingering(deleting);

  if (error && !c) return <LoadError message={errorText(error)} onRetry={() => void refetch()} />;
  if (!c) return <Skeleton className="h-96 w-full rounded-card" />;
  const isSelf = user?.id === c.id;

  return (
    <>
      <AdminPageHeader
        back={{ href: adminRoutes.customers, label: t('back') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {c.name}
            {c.role === 'admin' && <Chip dot="sky">{t('admin')}</Chip>}
            {c.isOwner && <Chip dot="salmon">{t('owner')}</Chip>}
            {c.isDisabled ? (
              <Chip dot="danger">{t('disabled')}</Chip>
            ) : c.emailVerified ? (
              <Chip dot="olive">{t('active')}</Chip>
            ) : (
              <Chip dot="muted">{t('unverified')}</Chip>
            )}
          </span>
        }
        description={
          c.autoDeleteAt
            ? `${t('joined', { at: formatDateTime(c.createdAt, locale) })} · ${t('autoDelete', { date: formatDateTime(c.autoDeleteAt, locale) })}`
            : t('joined', { at: formatDateTime(c.createdAt, locale) })
        }
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => setEditing(true)}
              icon={<Pencil aria-hidden strokeWidth={1.8} className="size-4" />}
            >
              {t('edit')}
            </Button>
            {c.isOwner ? null : c.isDisabled ? (
              <Button variant="secondary" onClick={() => setConfirm(true)}>
                {t('enable')}
              </Button>
            ) : (
              <Button
                variant="danger"
                disabled={isSelf}
                title={isSelf ? t('selfDisable') : undefined}
                onClick={() => setConfirm(true)}
              >
                {t('disable')}
              </Button>
            )}
            {c.viewerIsOwner && c.role !== 'admin' && (
              <Button
                variant="danger"
                onClick={() => setDeleting(true)}
                icon={<Trash2 aria-hidden strokeWidth={1.8} className="size-4" />}
              >
                {t('delete')}
              </Button>
            )}
          </>
        }
      />
      {(isSelf || c.isOwner) && (
        <p className="-mt-3 mb-4 text-xs text-muted">
          {t(c.isOwner ? 'ownerDisable' : 'selfDisable')}
        </p>
      )}
      {c.viewerIsOwner && c.role === 'admin' && !c.isOwner && (
        <p className="-mt-3 mb-4 text-xs text-muted">{t('deleteAdminHint')}</p>
      )}

      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          [t('orders'), String(c.orderCount)],
          [t('spent'), formatBaht(c.totalSpentSatang)],
          [t('lastOrder'), c.lastOrderAt ? formatDateTime(c.lastOrderAt, locale) : '—'],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 rounded-card bg-cloud p-4 shadow-sm">
            <span className="text-xs text-muted">{label}</span>
            <span className="text-base font-semibold tabular-nums md:text-xl">{value}</span>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminPanel title={t('profile')}>
          <dl className="flex flex-col gap-2">
            <DetailRow label={t('email')}>{c.email}</DetailRow>
            <DetailRow label={t('phone')}>{c.phone ?? '—'}</DetailRow>
            <DetailRow label={t('language')}>{c.locale === 'th' ? 'ไทย' : 'English'}</DetailRow>
          </dl>
        </AdminPanel>
        <AdminPanel title={t('addresses', { count: c.addresses.length })}>
          {c.addresses.length === 0 ? (
            <p className="text-sm text-muted">{t('noAddresses')}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {c.addresses.map((a) => (
                <li key={a.id} className="text-sm">
                  <p className="flex items-center gap-2 font-medium">
                    {a.label}
                    {a.isDefault && <Chip>{t('default')}</Chip>}
                  </p>
                  <p>
                    {a.recipientName} · <span className="tabular-nums">{a.recipientPhone}</span>
                  </p>
                  <p className="text-muted">
                    {a.line1} {a.subdistrict} {a.district} {tProvince(a.province)} {a.postcode}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </AdminPanel>
      </div>

      <h2 className="mt-6 mb-3 text-base font-medium">
        {t('ordersTitle', { count: c.orders.length })}
      </h2>
      {c.orders.length === 0 ? (
        <p className="text-sm text-muted">{t('noOrders')}</p>
      ) : (
        <DataTable label={t('ordersTitle', { count: c.orders.length })} minWidth={420}>
          <thead>
            <tr>
              <Th>{t('orderNo')}</Th>
              <Th>{t('delivery')}</Th>
              <Th className="text-right">{t('total')}</Th>
              <Th>{t('status')}</Th>
            </tr>
          </thead>
          <tbody>
            {c.orders.map((o) => (
              <tr key={o.id} className="relative hover:bg-cloud-2/60">
                <Td>
                  <Link
                    href={adminOrderPath(o.id)}
                    className="font-medium tabular-nums after:absolute after:inset-0 hover:underline"
                  >
                    {o.orderNo}
                  </Link>
                  {o.needsRefund && (
                    <span className="block text-xs text-danger">{t('needsRefund')}</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap">{formatMediumDate(o.deliveryDate, locale)}</Td>
                <Td className="text-right tabular-nums">{formatBaht(o.totalSatang)}</Td>
                <Td>
                  <OrderStatusChip status={o.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}

      <div className="mt-6 mb-3 flex items-center justify-between">
        <h2 className="text-base font-medium">{t('presetsTitle', { count: c.presets.length })}</h2>
        {c.presets.length > 0 && (
          <Link
            href={`${adminRoutes.presets}?customerId=${c.id}`}
            className="text-sm text-muted hover:text-ink"
          >
            {t('managePresets')}
          </Link>
        )}
      </div>
      {c.presets.length === 0 ? (
        <p className="text-sm text-muted">{t('noPresets')}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {c.presets.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-3 rounded-card bg-cloud p-4 shadow-sm"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-sm font-medium">{p.name}</span>
                <PresetBadges availability={p.availability} />
              </div>
              <span className="shrink-0 text-sm whitespace-nowrap tabular-nums">
                {p.availability.priceSatang === null ? '—' : formatBaht(p.availability.priceSatang)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {editShown && <EditModal open={editing} customer={c} onClose={() => setEditing(false)} />}
      {deleteShown && (
        <DeleteModal open={deleting} customer={c} onClose={() => setDeleting(false)} />
      )}
      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={
          c.isDisabled ? t('enableTitle', { name: c.name }) : t('disableTitle', { name: c.name })
        }
        description={c.isDisabled ? t('enableBody') : t('disableBody')}
        confirmLabel={c.isDisabled ? t('enable') : t('disable')}
        danger={!c.isDisabled}
        pending={update.isPending}
        onConfirm={async () => {
          try {
            await update.mutateAsync({ isDisabled: !c.isDisabled });
            setConfirm(false);
            toast(c.isDisabled ? t('enabled') : t('disabledToast'));
          } catch (err) {
            setConfirm(false);
            toast(
              isApiRequestError(err, ErrorCode.ADMIN_SELF_DISABLE)
                ? t('selfDisable')
                : errorText(err),
            );
          }
        }}
      />
    </>
  );
}
