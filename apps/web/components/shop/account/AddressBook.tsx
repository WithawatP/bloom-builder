'use client';

import { type Address, MAX_ADDRESSES_PER_USER, seedPalette } from '@bloom-builder/shared';
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { Modal } from '@/components/ui/Modal';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { useErrorText } from '@/lib/errors';
import { useAddresses, useDeleteAddress, useSetDefaultAddress } from '@/lib/queries/account';
import { formatAddressLine } from '@bloom-builder/shared/thai-address';
import { AddressFormModal } from './AddressFormModal';
import { SectionTitle } from '@/components/ui/Heading';

type Editor = { mode: 'closed' } | { mode: 'add' } | { mode: 'edit'; address: Address };

/** 0812345678 → 081-234-5678 (display only; stored digits-only). */
export function formatPhone(phone: string): string {
  if (/^0\d{9}$/.test(phone)) return `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}`;
  if (/^0\d{8}$/.test(phone)) return `${phone.slice(0, 2)}-${phone.slice(2, 5)}-${phone.slice(5)}`;
  return phone;
}

export function AddressBook() {
  const t = useTranslations('Address');
  const tCommon = useTranslations('Common');
  const errorText = useErrorText();
  const addresses = useAddresses();
  const [editor, setEditor] = useState<Editor>({ mode: 'closed' });
  const [toDelete, setToDelete] = useState<Address | null>(null);

  const list = addresses.data ?? [];
  const atLimit = list.length >= MAX_ADDRESSES_PER_USER;
  const addButton = (
    <Button
      variant="secondary"
      size="sm"
      icon={<Plus aria-hidden strokeWidth={2} className="size-4" />}
      onClick={() => setEditor({ mode: 'add' })}
      disabled={atLimit}
    >
      {t('add')}
    </Button>
  );

  return (
    <section aria-labelledby="addresses-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionTitle id="addresses-heading">{t('heading')}</SectionTitle>
          {addresses.isSuccess && list.length > 0 && (
            <p className="text-xs text-muted">
              {t('count', { count: list.length, max: MAX_ADDRESSES_PER_USER })}
            </p>
          )}
        </div>
        {addresses.isSuccess && list.length > 0 && addButton}
      </div>

      {addresses.isPending && (
        <div role="status" className="grid gap-4 lg:grid-cols-2 lg:gap-6">
          <span className="sr-only">{tCommon('loading')}</span>
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-40 rounded-card" />
          ))}
        </div>
      )}

      {addresses.isError && (
        <Panel className="flex flex-col items-start gap-4">
          <FormAlert message={errorText(addresses.error)} className="w-full" />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void addresses.refetch()}
            loading={addresses.isFetching}
          >
            {tCommon('retry')}
          </Button>
        </Panel>
      )}

      {addresses.isSuccess && list.length === 0 && (
        <Panel>
          <EmptyState
            message={t('empty')}
            flowerColor={seedPalette.flowers.peony}
            action={addButton}
          />
        </Panel>
      )}

      {addresses.isSuccess && list.length > 0 && (
        <ul className="grid gap-4 lg:grid-cols-2 lg:gap-6">
          {list.map((address) => (
            <li key={address.id}>
              <AddressCard
                address={address}
                onEdit={() => setEditor({ mode: 'edit', address })}
                onDelete={() => setToDelete(address)}
              />
            </li>
          ))}
        </ul>
      )}
      {atLimit && (
        <p className="mt-3 text-sm text-muted">
          {t('limitReached', { max: MAX_ADDRESSES_PER_USER })}
        </p>
      )}

      <AddressFormModal
        open={editor.mode !== 'closed'}
        address={editor.mode === 'edit' ? editor.address : undefined}
        isFirst={list.length === 0}
        onClose={() => setEditor({ mode: 'closed' })}
      />
      <DeleteAddressModal address={toDelete} onClose={() => setToDelete(null)} />
    </section>
  );
}

function AddressCard({
  address,
  onEdit,
  onDelete,
}: {
  address: Address;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('Address');
  const tCommon = useTranslations('Common');
  const locale = useLocale();
  const toast = useToast();
  const errorText = useErrorText();
  const setDefault = useSetDefaultAddress();

  async function makeDefault() {
    try {
      await setDefault.mutateAsync(address.id);
      toast(t('defaultSet'), { tone: 'success' });
    } catch (error) {
      toast(errorText(error), { tone: 'error' });
    }
  }

  return (
    <Panel as="article" aria-label={address.label} className="flex h-full flex-col gap-4">
      {/* Name row: the default badge sits at its right end. */}
      <div className="flex min-h-7 items-center gap-2">
        <MapPin aria-hidden strokeWidth={1.8} className="size-5 shrink-0 text-muted" />
        <h3 className="min-w-0 flex-1 font-medium wrap-anywhere text-ink">{address.label}</h3>
        {address.isDefault && (
          <Chip dot="olive" className="shrink-0">
            {t('default')}
          </Chip>
        )}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <p className="text-ink">
          {address.recipientName} ·{' '}
          <span className="tabular-nums">{formatPhone(address.recipientPhone)}</span>
        </p>
        <p className="text-muted">{formatAddressLine(address, locale)}</p>
        {address.note && <p className="text-muted">{t('noteValue', { note: address.note })}</p>}
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon={<Pencil aria-hidden strokeWidth={1.8} className="size-4" />}
          onClick={onEdit}
        >
          {tCommon('edit')}
        </Button>
        {!address.isDefault && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void makeDefault()}
            loading={setDefault.isPending}
          >
            {t('makeDefaultAction')}
          </Button>
        )}
        <Button
          variant="danger"
          size="sm"
          className="ml-auto"
          icon={<Trash2 aria-hidden strokeWidth={1.8} className="size-4" />}
          onClick={onDelete}
        >
          {tCommon('delete')}
        </Button>
      </div>
    </Panel>
  );
}

function DeleteAddressModal({
  address,
  onClose,
}: {
  address: Address | null;
  onClose: () => void;
}) {
  const t = useTranslations('Address');
  const tCommon = useTranslations('Common');
  const toast = useToast();
  const errorText = useErrorText();
  const deleteAddress = useDeleteAddress();
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onClose();
  }

  async function confirm() {
    if (!address) return;
    setError(null);
    try {
      await deleteAddress.mutateAsync(address.id);
      toast(t('deleted'), { tone: 'success' });
      close();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Modal
      open={address !== null}
      onClose={close}
      size="sm"
      dismissible={!deleteAddress.isPending}
      title={t('deleteTitle')}
      description={
        address
          ? t(address.isDefault ? 'deleteDefaultBody' : 'deleteBody', { label: address.label })
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={deleteAddress.isPending}>
            {tCommon('cancel')}
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={deleteAddress.isPending}>
            {t('deleteConfirm')}
          </Button>
        </>
      }
    >
      {error && <FormAlert message={error} />}
    </Modal>
  );
}
