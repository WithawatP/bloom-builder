'use client';

import {
  type AdminOrder,
  ErrorCode,
  isCancellableStatus,
  nextOrderStatus,
  ORDER_CANCEL_REASON_MAX,
  previousOrderStatus,
  type UpdateOrderStatusRequest,
} from '@bloom-builder/shared';
import { ArrowRight, CircleAlert, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { OrderStatusChip } from '@/components/shop/orders/order-ui';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Textarea } from '@/components/ui/Input';
import { Menu } from '@/components/ui/Menu';
import { useToast } from '@/components/ui/Toast';
import { isApiRequestError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { formatBaht } from '@/lib/money';
import { useMarkRefunded, useRevertOrderStatus, useUpdateOrderStatus } from '@/lib/queries/admin';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

/** "paid → preparing" with the status chips, inside a confirm dialog. */
function StatusChange({ from, to }: { from: AdminOrder['status']; to: AdminOrder['status'] }) {
  return (
    <p className="flex flex-wrap items-center gap-2">
      <OrderStatusChip status={from} />
      <ArrowRight aria-hidden strokeWidth={2} className="size-4 text-muted" />
      <OrderStatusChip status={to} />
    </p>
  );
}

/**
 * The next step (M5.1): always asks first — "เปลี่ยนจาก <เดิม> → <ใหม่>" — so a stray tap on a
 * tablet does not move the order.
 */
export function NextStepButton({ order }: { order: AdminOrder }) {
  const t = useTranslations('Admin.orderDetail');
  const tStatus = useTranslations('OrderStatus');
  const toast = useToast();
  const errorText = useErrorText();
  const update = useUpdateOrderStatus(order.id);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = nextOrderStatus(order.status);
  if (!next) return null;
  const close = () => {
    setOpen(false);
    setError(null);
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t(`next.${next}` as 'next.preparing')}</Button>
      <ConfirmModal
        open={open}
        onClose={close}
        title={t('moveTitle', { orderNo: order.orderNo })}
        description={t('moveBody', { from: tStatus(order.status), to: tStatus(next) })}
        confirmLabel={t(`next.${next}` as 'next.preparing')}
        danger={false}
        pending={update.isPending}
        error={error}
        onConfirm={async () => {
          try {
            await update.mutateAsync({
              from: order.status,
              status: next as UpdateOrderStatusRequest['status'],
            });
            close();
            toast(t('moved', { status: tStatus(next) }));
          } catch (err) {
            setError(
              isApiRequestError(err, ErrorCode.ORDER_STATUS_CONFLICT)
                ? t('conflict')
                : errorText(err),
            );
          }
        }}
      >
        <StatusChange from={order.status} to={next} />
      </ConfirmModal>
    </>
  );
}

/**
 * ⋯ → "แก้ไขสถานะ" (M5.1): one step back, with a reason, for a status pressed by mistake. Not a
 * main button on purpose. Never back to pending_payment; cancelled/expired cannot be restored.
 */
export function RevertControl({ order }: { order: AdminOrder }) {
  const t = useTranslations('Admin.orderDetail');
  const tStatus = useTranslations('OrderStatus');
  const toast = useToast();
  const errorText = useErrorText();
  const revert = useRevertOrderStatus(order.id);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const previous = previousOrderStatus(order.status);
  const close = () => {
    setOpen(false);
    setError(null);
  };
  return (
    <>
      <Menu
        label={t('more')}
        items={[
          {
            key: 'revert',
            label: t('revert'),
            icon: <Undo2 strokeWidth={1.8} className="size-4" />,
            disabled: !previous,
            onSelect: () => setOpen(true),
          },
        ]}
      />
      {previous && (
        <ConfirmModal
          open={open}
          onClose={close}
          title={t('revertTitle', { orderNo: order.orderNo })}
          description={t('revertBody', {
            from: tStatus(order.status),
            to: tStatus(previous),
          })}
          confirmLabel={t('revertConfirm', { status: tStatus(previous) })}
          danger={false}
          pending={revert.isPending}
          error={error}
          onConfirm={async () => {
            if (!reason.trim()) {
              setError(t('revertReasonRequired'));
              return;
            }
            try {
              await revert.mutateAsync({ from: order.status, reason: reason.trim() });
              close();
              setReason('');
              toast(t('reverted', { status: tStatus(previous) }));
            } catch (err) {
              setError(
                isApiRequestError(err, ErrorCode.ORDER_STATUS_CONFLICT)
                  ? t('conflict')
                  : errorText(err),
              );
            }
          }}
        >
          <div className="flex flex-col gap-4">
            <StatusChange from={order.status} to={previous} />
            <Field label={t('reason')} required>
              {(field) => (
                <Textarea
                  {...field}
                  value={reason}
                  maxLength={ORDER_CANCEL_REASON_MAX}
                  enterKeyHint="done"
                  onChange={(e) => {
                    setReason(e.target.value);
                    setError(null);
                  }}
                  placeholder={t('revertPlaceholder')}
                />
              )}
            </Field>
          </div>
        </ConfirmModal>
      )}
    </>
  );
}

export function CancelControl({ order }: { order: AdminOrder }) {
  const t = useTranslations('Admin.orderDetail');
  const toast = useToast();
  const errorText = useErrorText();
  const update = useUpdateOrderStatus(order.id);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!isCancellableStatus(order.status)) return null;
  const close = () => {
    setOpen(false);
    setError(null);
  };
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        {t('cancel')}
      </Button>
      <ConfirmModal
        open={open}
        onClose={close}
        title={t('cancelTitle', { orderNo: order.orderNo })}
        description={t('cancelBody')}
        confirmLabel={t('cancelConfirm')}
        pending={update.isPending}
        error={error}
        onConfirm={async () => {
          if (!reason.trim()) {
            setError(t('reasonRequired'));
            return;
          }
          try {
            await update.mutateAsync({
              from: order.status,
              status: 'cancelled',
              reason: reason.trim(),
            });
            close();
            setReason('');
            toast(t('cancelled'));
          } catch (err) {
            setError(
              isApiRequestError(err, ErrorCode.ORDER_STATUS_CONFLICT)
                ? t('conflict')
                : errorText(err),
            );
          }
        }}
      >
        <Field label={t('reason')} required>
          {(field) => (
            <Textarea
              {...field}
              value={reason}
              maxLength={ORDER_CANCEL_REASON_MAX}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              placeholder={t('reasonPlaceholder')}
            />
          )}
        </Field>
      </ConfirmModal>
    </>
  );
}

export function RefundBanner({ order }: { order: AdminOrder }) {
  const t = useTranslations('Admin.orderDetail');
  const toast = useToast();
  const errorText = useErrorText();
  const refund = useMarkRefunded(order.id);
  const [confirm, setConfirm] = useState(false);
  if (!order.needsRefund) return null;
  return (
    <div
      role="status"
      className="mb-4 flex flex-col gap-3 rounded-card bg-danger/10 p-4 md:flex-row md:items-center md:justify-between"
    >
      <div className="flex gap-3">
        <CircleAlert aria-hidden strokeWidth={2} className="mt-0.5 size-5 shrink-0 text-danger" />
        <div className="flex flex-col gap-0.5">
          <p className="font-medium text-danger">
            {t('refundTitle', { total: formatBaht(order.pricing.totalSatang) })}
          </p>
          <p className="text-sm text-ink">
            {order.paidAfterExpiry ? t('refundLate') : t('refundCancelled')}
          </p>
        </div>
      </div>
      <Button variant="secondary" size="sm" onClick={() => setConfirm(true)}>
        {t('markRefunded')}
      </Button>
      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('markRefundedTitle')}
        description={t('markRefundedBody', { total: formatBaht(order.pricing.totalSatang) })}
        confirmLabel={t('markRefunded')}
        danger={false}
        pending={refund.isPending}
        onConfirm={async () => {
          try {
            await refund.mutateAsync(undefined);
            setConfirm(false);
            toast(t('refunded'));
          } catch (err) {
            toast(errorText(err));
          }
        }}
      />
    </div>
  );
}
