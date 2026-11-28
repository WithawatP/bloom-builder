'use client';

import {
  type AdminOrder,
  ErrorCode,
  isCancellableStatus,
  type Locale,
  nextOrderStatus,
  ORDER_CANCEL_REASON_MAX,
  previousOrderStatus,
  type UpdateOrderStatusRequest,
} from '@bloom-builder/shared';
import { ArrowRight, Box, CircleAlert, Printer, Undo2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { BouquetSnapshot } from '@/components/shop/orders/BouquetSnapshot';
import { OrderStatusChip, PriceLines } from '@/components/shop/orders/order-ui';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Textarea } from '@/components/ui/Input';
import { Menu } from '@/components/ui/Menu';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { Link } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { formatDateTime, formatLongDate, formatMediumDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import {
  useAdminOrder,
  useMarkRefunded,
  useRevertOrderStatus,
  useUpdateOrderStatus,
} from '@/lib/queries/admin';
import { adminCustomerPath, adminFlowerPath, adminOrderPrintPath, adminRoutes } from '@/lib/routes';
import { AdminPageHeader, AdminPanel, DetailRow, LoadError, Swatch, usePersonName } from '../ui';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

const OrderBouquetViewer = dynamic(() => import('./OrderBouquetViewer'), {
  ssr: false,
  loading: () => <Skeleton className="size-full" />,
});

/** Groups the stems by flower: "Tulip ×2". */
export function stemGroups(order: Pick<AdminOrder, 'stems'>) {
  const groups = new Map<
    string,
    {
      flowerId: string;
      name: AdminOrder['stems'][number]['name'];
      colorHex: string;
      count: number;
      unit: number;
    }
  >();
  for (const s of order.stems) {
    const g = groups.get(s.flowerId);
    if (g) g.count += 1;
    else
      groups.set(s.flowerId, {
        flowerId: s.flowerId,
        name: s.name,
        colorHex: s.colorHex,
        count: 1,
        unit: s.unitPriceSatang,
      });
  }
  return [...groups.values()];
}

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
function NextStepButton({ order }: { order: AdminOrder }) {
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
function RevertControl({ order }: { order: AdminOrder }) {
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

function CancelControl({ order }: { order: AdminOrder }) {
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

function RefundBanner({ order }: { order: AdminOrder }) {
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

function Timeline({ order }: { order: AdminOrder }) {
  const t = useTranslations('Admin.orderDetail');
  const locale = useLocale() as Locale;
  return (
    <ol className="flex flex-col gap-3">
      {order.statusHistory.map((h, i) => (
        <li key={i} className="flex gap-3">
          {h.type === 'revert' ? (
            <Undo2 aria-hidden strokeWidth={2} className="mt-0.5 size-3.5 shrink-0 text-muted" />
          ) : (
            <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full bg-line" />
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              {h.type === 'revert' && <span className="text-sm text-ink">{t('revertedTo')}</span>}
              <OrderStatusChip status={h.status} />
              <span className="text-xs text-muted tabular-nums">
                {formatDateTime(h.at, locale)}
              </span>
            </div>
            <span className="text-xs text-muted">
              {h.by === 'admin' ? t('byAdmin', { name: h.byName ?? '—' }) : t(`by.${h.by}`)}
            </span>
            {h.note && <span className="text-sm text-ink">“{h.note}”</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * /admin/orders/:id (docs/SPEC.md §8): snapshot + read-only 3D, flowers with the lots they came
 * from, delivery, card message, price, payment, timeline; one-step status buttons, cancel (asks
 * for a reason; stems go back to their lots, refund flagged) and the printable arrangement sheet.
 */
export function OrderDetail({ id }: { id: string }) {
  const t = useTranslations('Admin.orderDetail');
  const tProvince = useTranslations('Province');
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const personName = usePersonName();
  const { data: order, error, refetch, isPending } = useAdminOrder(id);
  const [show3d, setShow3d] = useState(false);

  if (error && !order)
    return <LoadError message={errorText(error)} onRetry={() => void refetch()} />;
  if (isPending || !order) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full rounded-card" />
      </div>
    );
  }
  const a = order.delivery.address;
  const lotsOf = (flowerId: string) => order.lotAllocations.filter((l) => l.flowerId === flowerId);

  return (
    <>
      <AdminPageHeader
        back={{ href: adminRoutes.orders, label: t('back') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="tabular-nums">{order.orderNo}</span>
            <OrderStatusChip status={order.status} />
          </span>
        }
        description={t('placed', { at: formatDateTime(order.createdAt, locale) })}
        actions={
          <>
            <Link
              href={adminOrderPrintPath(order.id)}
              target="_blank"
              className={buttonClasses({ variant: 'secondary' })}
            >
              <Printer aria-hidden strokeWidth={1.8} className="size-4" />
              {t('print')}
            </Link>
            <CancelControl order={order} />
            <NextStepButton order={order} />
            <RevertControl order={order} />
          </>
        }
      />
      <RefundBanner order={order} />
      {order.cancelReason && (
        <p className="mb-4 text-sm text-muted">
          {t('cancelReasonShown', { reason: order.cancelReason })}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-4">
          <AdminPanel
            title={t('bouquet')}
            action={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShow3d((v) => !v)}
                icon={<Box aria-hidden strokeWidth={1.8} className="size-4" />}
              >
                {show3d ? t('showPhoto') : t('show3d')}
              </Button>
            }
          >
            <div className="aspect-square w-full overflow-hidden rounded-field bg-background">
              {show3d ? (
                <OrderBouquetViewer
                  label={t('viewerLabel', { orderNo: order.orderNo })}
                  stems={order.stems}
                  paperHex={order.paper.colorHex}
                  ribbonHex={order.ribbon.colorHex}
                />
              ) : (
                <BouquetSnapshot
                  src={order.snapshotImageUrl}
                  alt={t('snapshotAlt', { orderNo: order.orderNo })}
                  size={800}
                  className="size-full object-cover"
                  iconClassName="size-24"
                />
              )}
            </div>
            {show3d && <p className="mt-2 text-xs text-muted">{t('viewerHint')}</p>}
          </AdminPanel>

          <AdminPanel title={t('stemsTitle', { count: order.stems.length })}>
            <ul className="flex flex-col divide-y divide-line">
              {stemGroups(order).map((g) => (
                <li key={g.flowerId} className="flex flex-col gap-1 py-2.5">
                  <div className="flex items-center gap-3 text-sm">
                    <Swatch color={g.colorHex} />
                    <Link href={adminFlowerPath(g.flowerId)} className="hover:underline">
                      {g.name[locale]} ×{g.count}
                    </Link>
                    <span className="ml-auto tabular-nums">{formatBaht(g.unit * g.count)}</span>
                  </div>
                  {lotsOf(g.flowerId).map((l) => (
                    <p key={l.lotId} className="pl-7 text-xs text-muted tabular-nums">
                      {l.expiresAt
                        ? t('fromLot', {
                            qty: l.qty,
                            received: formatDateTime(l.receivedAt!, locale),
                            expires: formatMediumDate(l.expiresAt, locale),
                          })
                        : t('fromDeletedLot', { qty: l.qty })}
                    </p>
                  ))}
                </li>
              ))}
              <li className="flex items-center gap-3 py-2.5 text-sm">
                <Swatch color={order.paper.colorHex} />
                {t('paper', { name: order.paper.name[locale] })}
                <span className="ml-auto tabular-nums">{formatBaht(order.paper.priceSatang)}</span>
              </li>
              <li className="flex items-center gap-3 py-2.5 text-sm">
                <Swatch color={order.ribbon.colorHex} />
                {t('ribbon', { name: order.ribbon.name[locale] })}
                <span className="ml-auto tabular-nums">{formatBaht(order.ribbon.priceSatang)}</span>
              </li>
            </ul>
            {order.lotAllocations.length === 0 && order.status !== 'expired' && (
              <p className="mt-2 text-xs text-muted">{t('noLots')}</p>
            )}
          </AdminPanel>
        </div>

        <div className="flex flex-col gap-4">
          <AdminPanel title={t('delivery')}>
            <dl className="flex flex-col gap-2">
              <DetailRow label={t('when')}>
                {formatLongDate(order.delivery.date, locale)} · {formatSlot(order.delivery.slot)}
              </DetailRow>
              <DetailRow label={t('recipient')}>
                {a.recipientName} ·{' '}
                <a href={`tel:${a.recipientPhone}`} className="tabular-nums hover:underline">
                  {a.recipientPhone}
                </a>
              </DetailRow>
              <DetailRow label={t('address')}>
                {a.line1} {a.subdistrict} {a.district} {tProvince(a.province)} {a.postcode}
                {a.note && <span className="block text-muted">{a.note}</span>}
              </DetailRow>
              <DetailRow label={t('cardMessage')}>
                {order.delivery.cardMessage ? (
                  <span className="whitespace-pre-wrap">“{order.delivery.cardMessage}”</span>
                ) : (
                  <span className="text-muted">{t('noCard')}</span>
                )}
              </DetailRow>
            </dl>
          </AdminPanel>

          <AdminPanel title={t('customer')}>
            <dl className="flex flex-col gap-2">
              <DetailRow label={t('name')}>
                {order.customer.deleted ? (
                  <span className="text-muted">{personName(order.customer)}</span>
                ) : (
                  <Link href={adminCustomerPath(order.customer.id)} className="hover:underline">
                    {order.customer.name}
                  </Link>
                )}
              </DetailRow>
              <DetailRow label={t('email')}>{order.customer.email || '—'}</DetailRow>
              <DetailRow label={t('phone')}>{order.customer.phone ?? '—'}</DetailRow>
            </dl>
          </AdminPanel>

          <div className="grid gap-4 xl:grid-cols-2">
            <AdminPanel title={t('price')}>
              <PriceLines
                pricing={order.pricing}
                deliveryLabel={t('deliveryFee', { province: tProvince(a.province) })}
              />
            </AdminPanel>
            <AdminPanel title={t('payment')}>
              <dl className="flex flex-col gap-2">
                <DetailRow label={t('provider')}>{order.payment.provider}</DetailRow>
                <DetailRow label={t('paymentStatus')}>
                  {t(`paymentStatuses.${order.payment.status}`)}
                </DetailRow>
                <DetailRow label={t('paidAt')}>
                  {order.payment.paidAt ? formatDateTime(order.payment.paidAt, locale) : '—'}
                </DetailRow>
                <DetailRow label={t('refund')}>
                  {t(`refundStatuses.${order.payment.refundStatus}`)}
                </DetailRow>
                {order.payment.paymentIntentId && (
                  <DetailRow label={t('paymentId')}>
                    <span className="break-all text-xs">{order.payment.paymentIntentId}</span>
                  </DetailRow>
                )}
              </dl>
            </AdminPanel>
          </div>

          <AdminPanel title={t('timeline')}>
            <Timeline order={order} />
          </AdminPanel>
        </div>
      </div>
    </>
  );
}
