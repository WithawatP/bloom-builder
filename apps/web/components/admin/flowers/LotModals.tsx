'use client';

import {
  addDays,
  ErrorCode,
  lotQuantitySchema,
  startOfBusinessDay,
  type StockLot,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ChipButton } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { isApiRequestError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useAdjustLot, useCreateLot } from '@/lib/queries/admin';

/** Fresh stems usually last about a week. */
const DEFAULT_SHELF_DAYS = 7;

/** Receive a delivery: quantity, received date (today by default), last fresh day, note. */
export function ReceiveLotModal({
  open,
  onClose,
  flowerId,
  flowerName,
}: {
  open: boolean;
  onClose: () => void;
  flowerId: string;
  flowerName: string;
}) {
  const t = useTranslations('Admin.lots');
  const toast = useToast();
  const errorText = useErrorText();
  const create = useCreateLot(flowerId);
  const today = todayInBusinessTz();
  const [qty, setQty] = useState('');
  const [received, setReceived] = useState(today);
  const [expires, setExpires] = useState(addDays(today, DEFAULT_SHELF_DAYS));
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'qty' | 'received' | 'expires', string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const quantity = Number(qty);
    const next: typeof errors = {};
    if (!lotQuantitySchema.safeParse(quantity).success) next.qty = t('qtyInvalid');
    if (!received || received > today) next.received = t('receivedInvalid');
    if (!expires || expires < received) next.expires = t('expiresInvalid');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    try {
      await create.mutateAsync({
        quantityReceived: quantity,
        // Today = now (FIFO orders by the moment); an earlier day = 09:00 that day.
        receivedAt:
          received === today
            ? undefined
            : new Date(startOfBusinessDay(received).getTime() + 9 * 3_600_000).toISOString(),
        expiresAt: expires,
        note: note.trim() || undefined,
      });
      toast(t('received', { qty: quantity, name: flowerName }));
      setQty('');
      setNote('');
      onClose();
    } catch (err) {
      setFormError(errorText(err));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('receiveTitle', { name: flowerName })}
      description={t('receiveBody')}
      dismissible={!create.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={create.isPending}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="receive-lot" loading={create.isPending}>
            {t('receive')}
          </Button>
        </>
      }
    >
      <form id="receive-lot" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t('qty')} error={errors.qty} required>
          {(f) => (
            <Input
              {...f}
              inputMode="numeric"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))}
              placeholder="30"
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('receivedAt')} error={errors.received} required>
            {(f) => (
              <Input
                {...f}
                type="date"
                max={today}
                value={received}
                onChange={(e) => setReceived(e.target.value)}
              />
            )}
          </Field>
          <Field label={t('expiresAt')} hint={t('expiresHint')} error={errors.expires} required>
            {(f) => (
              <Input
                {...f}
                type="date"
                min={received}
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label={t('note')} hint={t('optional')}>
          {(f) => (
            <Input
              {...f}
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('notePlaceholder')}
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

const QUICK_REASONS = ['wilted', 'bruised', 'broken'] as const;

/** Write stems off (waste) with a reason. Never more than are left. */
export function AdjustLotModal({
  lot,
  flowerId,
  onClose,
}: {
  lot: StockLot | null;
  flowerId: string;
  onClose: () => void;
}) {
  const t = useTranslations('Admin.lots');
  const toast = useToast();
  const errorText = useErrorText();
  const adjust = useAdjustLot(flowerId);
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'qty' | 'reason', string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const remaining = lot?.quantityRemaining ?? 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!lot) return;
    const quantity = Number(qty);
    const next: typeof errors = {};
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > remaining) {
      next.qty = t('adjustQtyInvalid', { max: remaining });
    }
    if (!reason.trim()) next.reason = t('reasonRequired');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    try {
      await adjust.mutateAsync({ lotId: lot.id, body: { qty: quantity, reason: reason.trim() } });
      toast(t('adjusted', { qty: quantity }));
      setQty('');
      setReason('');
      onClose();
    } catch (err) {
      setFormError(
        isApiRequestError(err, ErrorCode.LOT_ADJUST_EXCEEDS_REMAINING)
          ? t('adjustQtyInvalid', {
              max: (err.details as { remaining?: number })?.remaining ?? remaining,
            })
          : errorText(err),
      );
    }
  }

  return (
    <Modal
      open={lot !== null}
      onClose={onClose}
      title={t('adjustTitle')}
      description={t('adjustBody', { remaining })}
      dismissible={!adjust.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={adjust.isPending}>
            {t('cancel')}
          </Button>
          <Button variant="danger" type="submit" form="adjust-lot" loading={adjust.isPending}>
            {t('adjust')}
          </Button>
        </>
      }
    >
      <form id="adjust-lot" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t('adjustQty')} error={errors.qty} required>
          {(f) => (
            <Input
              {...f}
              inputMode="numeric"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))}
            />
          )}
        </Field>
        <Field label={t('reason')} error={errors.reason} required>
          {(f) => (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                {QUICK_REASONS.map((r) => (
                  <ChipButton
                    key={r}
                    selected={reason === t(`reasons.${r}`)}
                    onClick={() => setReason(t(`reasons.${r}`))}
                  >
                    {t(`reasons.${r}`)}
                  </ChipButton>
                ))}
              </div>
              <Textarea
                {...f}
                value={reason}
                maxLength={200}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-20"
              />
            </div>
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
