'use client';

import type { Address } from '@bloom-builder/shared';
import { Check, MapPin, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';

/** Recipient line + address lines of a delivery address (muted address under the recipient). */
export function AddressAddress({ address: a }: { address: Address }) {
  const tProvince = useTranslations('Province');
  return (
    <>
      <span className="text-ink">
        {a.recipientName} · <span className="tabular-nums">{a.recipientPhone}</span>
      </span>
      <span className="text-muted">
        {a.line1} {a.subdistrict} {a.district} {tProvince(a.province)} {a.postcode}
      </span>
    </>
  );
}

/**
 * Choose the delivery address at checkout (a bottom sheet on phones): the saved addresses as radio
 * cards, picking one closes the sheet; "add address" opens the address form.
 */
export function AddressPickerModal({
  open,
  addresses,
  value,
  feeOf,
  isClosed,
  onChange,
  onAdd,
  onClose,
}: {
  open: boolean;
  addresses: readonly Address[];
  value: string | null;
  feeOf: (address: Address) => string | null;
  /** Delivery to its province is paused for now (M5.1): still pickable, marked instead of a fee. */
  isClosed: (address: Address) => boolean;
  onChange: (id: string) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('Checkout.address');
  const name = useId();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('pickTitle')}
      footer={
        <Button
          variant="secondary"
          block
          icon={<Plus strokeWidth={1.8} className="size-4" />}
          onClick={onAdd}
        >
          {t('add')}
        </Button>
      }
    >
      <div role="radiogroup" aria-label={t('title')} className="flex flex-col gap-3 py-1">
        {addresses.map((a) => {
          const checked = a.id === value;
          const fee = feeOf(a);
          const closed = isClosed(a);
          return (
            <label
              key={a.id}
              data-raised={checked || undefined}
              className={cn(
                'relative flex cursor-pointer items-start gap-3 rounded-card bg-cloud-2 p-4 pressable has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-olive/55',
                // Picked: a cloud card with the olive ring fades in; hover: a soft shadow.
                'depth [--depth-inset:none] [--depth-rest:none]',
                checked
                  ? '[--depth-raised-bg:var(--color-cloud)] [--depth-raised:var(--shadow-md),var(--shadow-lift),inset_0_0_0_2px_var(--color-olive)]'
                  : '[--depth-raised:var(--shadow-sm)]',
              )}
            >
              <input
                type="radio"
                name={name}
                value={a.id}
                checked={checked}
                onChange={() => onChange(a.id)}
                className="sr-only"
              />
              <MapPin
                aria-hidden
                strokeWidth={1.8}
                className={cn('mt-0.5 size-5 shrink-0', checked ? 'text-olive-text' : 'text-muted')}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                  {a.label}
                  {a.isDefault && (
                    <span className="text-xs font-normal text-muted">{t('default')}</span>
                  )}
                </span>
                <AddressAddress address={a} />
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                {closed ? (
                  <span className="text-xs text-danger">{t('closedChip')}</span>
                ) : (
                  fee && (
                    <span className="text-xs text-muted tabular-nums">{t('fee', { fee })}</span>
                  )
                )}
                {checked && (
                  <Check aria-hidden strokeWidth={2} className="size-5 text-olive-text" />
                )}
              </span>
            </label>
          );
        })}
      </div>
    </Modal>
  );
}
