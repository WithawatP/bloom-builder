import type {
  AdminOrder,
  AdminOrderSummary,
  AdminPerson,
  AdminStatusEntry,
} from '@bloom-builder/shared';
import type { QueryFilter, Types } from 'mongoose';
import { type SnapshotUrl, snapshotImageUrl, toOrderDto } from '../orders/order.mapper';
import type { LeanOrder, Order } from '../orders/order.schema';

/** Money taken that must go back: cancelled by an admin, or paid after the order expired. */
export function needsRefund(o: Pick<LeanOrder, 'status' | 'payment'>): boolean {
  if (o.payment.refundStatus === 'manual_required') return true;
  // Late payments recorded before M5 have no refundStatus.
  return paidAfterExpiry(o) && o.payment.refundStatus !== 'refunded';
}

export function paidAfterExpiry(o: Pick<LeanOrder, 'status' | 'payment'>): boolean {
  return o.status === 'expired' && o.payment.status === 'succeeded';
}

/** Mongo filter matching `needsRefund`. */
export const NEEDS_REFUND_FILTER: QueryFilter<Order> = {
  $or: [
    { 'payment.refundStatus': 'manual_required' },
    {
      status: 'expired',
      'payment.status': 'succeeded',
      'payment.refundStatus': { $ne: 'refunded' },
    },
  ],
};

export function toAdminPerson(u: {
  _id: Types.ObjectId;
  name: string;
  email: string;
}): AdminPerson {
  return { id: u._id.toHexString(), name: u.name, email: u.email, deleted: false };
}

/** The user an order or preset points at no longer exists: the account was deleted (M5.2). */
export const DELETED_PERSON = (id: Types.ObjectId): AdminPerson => ({
  id: id.toHexString(),
  name: '',
  email: '',
  deleted: true,
});

export function toAdminOrderSummary(
  o: LeanOrder,
  customer: AdminPerson,
  snapshotUrl: SnapshotUrl,
): AdminOrderSummary {
  return {
    id: o._id.toHexString(),
    orderNo: o.orderNo,
    status: o.status,
    customer,
    deliveryDate: o.delivery.date,
    deliverySlot: o.delivery.slot,
    province: o.delivery.address.province,
    totalSatang: o.pricing.totalSatang,
    stemCount: o.stems.length,
    snapshotImageUrl: snapshotImageUrl(o, snapshotUrl),
    needsRefund: needsRefund(o),
    paidAfterExpiry: paidAfterExpiry(o),
    createdAt: o.createdAt.toISOString(),
  };
}

/** `admin:<id>` → admin + that id; anything else is its own kind. */
export function parseActor(by: string): { by: AdminStatusEntry['by']; adminId: string | null } {
  if (by.startsWith('admin:')) return { by: 'admin', adminId: by.slice('admin:'.length) };
  if (by === 'customer' || by === 'payment' || by === 'system') return { by, adminId: null };
  return { by: 'system', adminId: null };
}

export interface AdminOrderExtras {
  customer: AdminOrder['customer'];
  modelKeys: ReadonlyMap<string, string>;
  lots: ReadonlyMap<string, { receivedAt: Date; expiresAt: string }>;
  adminNames: ReadonlyMap<string, string>;
}

export function toAdminOrder(
  o: LeanOrder,
  extras: AdminOrderExtras,
  snapshotUrl: SnapshotUrl,
): AdminOrder {
  const base = toOrderDto(o, snapshotUrl);
  return {
    ...base,
    stems: base.stems.map((s) => ({ ...s, modelKey: extras.modelKeys.get(s.flowerId) ?? null })),
    customer: extras.customer,
    lotAllocations: o.lotAllocations.map((a) => {
      const lot = extras.lots.get(a.lotId.toHexString());
      return {
        lotId: a.lotId.toHexString(),
        flowerId: a.flowerId.toHexString(),
        qty: a.qty,
        receivedAt: lot ? lot.receivedAt.toISOString() : null,
        expiresAt: lot ? lot.expiresAt : null,
      };
    }),
    statusHistory: o.statusHistory.map((h) => {
      const actor = parseActor(h.by);
      return {
        status: h.status,
        at: h.at.toISOString(),
        by: actor.by,
        byName: actor.adminId ? (extras.adminNames.get(actor.adminId) ?? null) : null,
        type: h.type ?? 'change',
        note: h.note ?? null,
      };
    }),
    payment: {
      ...base.payment,
      paymentIntentId: o.payment.paymentIntentId ?? null,
      refundStatus: o.payment.refundStatus ?? (paidAfterExpiry(o) ? 'manual_required' : 'none'),
    },
    needsRefund: needsRefund(o),
    paidAfterExpiry: paidAfterExpiry(o),
    cancelReason: o.cancelReason ?? null,
  };
}
