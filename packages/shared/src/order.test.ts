import { describe, expect, it } from 'vitest';
import { CARD_MESSAGE_MAX, DELIVERY_MAX_DAYS_AHEAD } from './constants';
import {
  adminOrderListQuerySchema,
  revertOrderStatusRequestSchema,
  updateOrderStatusRequestSchema,
} from './admin';
import {
  checkoutRequestSchema,
  CUSTOMER_ORDER_STATUSES,
  customerStatusHistory,
  deliveryDates,
  deliveryDateWindow,
  formatOrderNo,
  isCustomerVisibleStatus,
  isCancellableStatus,
  isDeliveryDateAllowed,
  nextOrderStatus,
  ORDER_STATUSES,
  ORDER_NO_PATTERN,
  type OrderStatus,
  previousOrderStatus,
  SNAPSHOT_MAX_DATA_URL_LENGTH,
  snapshotImageSchema,
} from './order';

// 21 Nov 2026 23:30 in Bangkok is still the 21st there (16:30 UTC).
const lateEvening = new Date('2026-11-21T16:30:00Z');
// 22 Nov 2026 00:10 in Bangkok (17:10 UTC on the 21st).
const justAfterMidnight = new Date('2026-11-21T17:10:00Z');

describe('delivery window', () => {
  it('runs from tomorrow to 14 days ahead, in Asia/Bangkok', () => {
    expect(deliveryDateWindow(lateEvening)).toEqual({ min: '2026-11-22', max: '2026-12-05' });
    expect(deliveryDateWindow(justAfterMidnight)).toEqual({ min: '2026-11-23', max: '2026-12-06' });
  });

  it('allows only dates inside the window', () => {
    expect(isDeliveryDateAllowed('2026-11-21', lateEvening)).toBe(false); // today
    expect(isDeliveryDateAllowed('2026-11-22', lateEvening)).toBe(true);
    expect(isDeliveryDateAllowed('2026-12-05', lateEvening)).toBe(true);
    expect(isDeliveryDateAllowed('2026-12-06', lateEvening)).toBe(false);
    expect(isDeliveryDateAllowed('2026-02-30', lateEvening)).toBe(false);
    expect(isDeliveryDateAllowed('nope', lateEvening)).toBe(false);
  });

  it('lists every deliverable date', () => {
    const dates = deliveryDates(lateEvening);
    expect(dates).toHaveLength(DELIVERY_MAX_DAYS_AHEAD);
    expect(dates[0]).toBe('2026-11-22');
    expect(dates.at(-1)).toBe('2026-12-05');
  });
});

describe('order number', () => {
  it('is BB-YYYYMMDD-nnnn', () => {
    expect(formatOrderNo('2026-11-21', 7)).toBe('BB-20261121-0007');
    expect(formatOrderNo('2026-01-02', 9999)).toBe('BB-20260102-9999');
    expect(ORDER_NO_PATTERN.test(formatOrderNo('2026-11-21', 42))).toBe(true);
  });

  it('rejects sequences outside 1–9999', () => {
    expect(() => formatOrderNo('2026-11-21', 0)).toThrow(RangeError);
    expect(() => formatOrderNo('2026-11-21', 10_000)).toThrow(RangeError);
  });
});

describe('customer-visible statuses', () => {
  it('hide pending_payment and expired', () => {
    expect(isCustomerVisibleStatus('pending_payment')).toBe(false);
    expect(isCustomerVisibleStatus('expired')).toBe(false);
    for (const s of CUSTOMER_ORDER_STATUSES) expect(isCustomerVisibleStatus(s)).toBe(true);
  });
});

describe('checkout request', () => {
  const id = (n: number) => n.toString(16).padStart(24, '0');
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const body = {
    stems: [
      { flowerId: id(1), slot: 3 },
      { flowerId: id(1), slot: 0 },
    ],
    paperId: id(2),
    ribbonId: id(3),
    addressId: id(4),
    deliveryDate: '2026-11-25',
    deliverySlot: '09-12',
    snapshotImage: png,
  };

  it('drops a price sent by the client', () => {
    const parsed = checkoutRequestSchema.parse({ ...body, totalSatang: 1, pricing: { x: 1 } });
    expect(parsed).not.toHaveProperty('totalSatang');
    expect(parsed).not.toHaveProperty('pricing');
  });

  it('checks slot, card message length and snapshot format', () => {
    expect(checkoutRequestSchema.safeParse(body).success).toBe(true);
    expect(checkoutRequestSchema.safeParse({ ...body, deliverySlot: '18-21' }).success).toBe(false);
    expect(
      checkoutRequestSchema.safeParse({ ...body, cardMessage: 'ก'.repeat(CARD_MESSAGE_MAX) })
        .success,
    ).toBe(true);
    expect(
      checkoutRequestSchema.safeParse({ ...body, cardMessage: 'ก'.repeat(CARD_MESSAGE_MAX + 1) })
        .success,
    ).toBe(false);
    expect(checkoutRequestSchema.parse({ ...body, cardMessage: '  hi  ' }).cardMessage).toBe('hi');
  });

  it('accepts only WebP and PNG data URLs within the size limit', () => {
    expect(snapshotImageSchema.safeParse(png).success).toBe(true);
    expect(snapshotImageSchema.safeParse('data:image/webp;base64,UklGRg==').success).toBe(true);
    expect(snapshotImageSchema.safeParse('data:image/jpeg;base64,AAAA').success).toBe(false);
    expect(snapshotImageSchema.safeParse('https://example.com/a.png').success).toBe(false);
    const huge = 'data:image/png;base64,' + 'A'.repeat(SNAPSHOT_MAX_DATA_URL_LENGTH);
    expect(snapshotImageSchema.safeParse(huge).success).toBe(false);
  });
});

describe('admin status flow (M5)', () => {
  it('moves one step forward and stops at delivered', () => {
    expect(nextOrderStatus('paid')).toBe('preparing');
    expect(nextOrderStatus('preparing')).toBe('out_for_delivery');
    expect(nextOrderStatus('out_for_delivery')).toBe('delivered');
    expect(nextOrderStatus('delivered')).toBeNull();
    expect(nextOrderStatus('pending_payment')).toBeNull();
    expect(nextOrderStatus('cancelled')).toBeNull();
    expect(nextOrderStatus('expired')).toBeNull();
  });

  it('cancels from paid and preparing only', () => {
    expect(ORDER_STATUSES.filter(isCancellableStatus)).toEqual(['paid', 'preparing']);
  });

  it('a cancellation needs a reason', () => {
    expect(
      updateOrderStatusRequestSchema.safeParse({ status: 'cancelled', from: 'paid' }).success,
    ).toBe(false);
    expect(
      updateOrderStatusRequestSchema.safeParse({ status: 'cancelled', from: 'paid', reason: '  ' })
        .success,
    ).toBe(false);
    expect(
      updateOrderStatusRequestSchema.safeParse({
        status: 'cancelled',
        from: 'paid',
        reason: 'ลูกค้าขอยกเลิก',
      }).success,
    ).toBe(true);
    expect(
      updateOrderStatusRequestSchema.safeParse({ status: 'preparing', from: 'paid' }).success,
    ).toBe(true);
    // Admins never move an order back to paid or pending.
    expect(updateOrderStatusRequestSchema.safeParse({ status: 'paid', from: 'paid' }).success).toBe(
      false,
    );
  });

  it('admin list queries default to the nearest delivery and page 1', () => {
    expect(adminOrderListQuerySchema.parse({})).toMatchObject({
      sort: 'delivery_nearest',
      page: 1,
    });
    expect(adminOrderListQuerySchema.parse({ page: '3', needsRefund: 'true' })).toMatchObject({
      page: 3,
      needsRefund: true,
    });
    expect(adminOrderListQuerySchema.safeParse({ page: '0' }).success).toBe(false);
  });
});

describe('admin status revert (M5.1)', () => {
  it('steps back one status, never to pending_payment and never out of cancelled/expired', () => {
    expect(previousOrderStatus('delivered')).toBe('out_for_delivery');
    expect(previousOrderStatus('out_for_delivery')).toBe('preparing');
    expect(previousOrderStatus('preparing')).toBe('paid');
    expect(previousOrderStatus('paid')).toBeNull();
    expect(previousOrderStatus('pending_payment')).toBeNull();
    expect(previousOrderStatus('cancelled')).toBeNull();
    expect(previousOrderStatus('expired')).toBeNull();
  });

  it('a revert needs a reason', () => {
    expect(revertOrderStatusRequestSchema.safeParse({ from: 'preparing' }).success).toBe(false);
    expect(
      revertOrderStatusRequestSchema.safeParse({ from: 'preparing', reason: '  ' }).success,
    ).toBe(false);
    expect(
      revertOrderStatusRequestSchema.safeParse({ from: 'preparing', reason: 'กดผิด' }).success,
    ).toBe(true);
  });

  it('the customer history follows the current status and hides reverts', () => {
    const h = (status: OrderStatus, type: 'change' | 'revert' = 'change') => ({ status, type });
    const statuses = (list: { status: OrderStatus }[]) => list.map((e) => e.status);
    expect(
      statuses(
        customerStatusHistory([
          h('pending_payment'),
          h('paid'),
          h('preparing'),
          h('out_for_delivery'),
          h('preparing', 'revert'),
        ]),
      ),
    ).toEqual(['pending_payment', 'paid', 'preparing']);
    // Back twice, then forward again and cancelled.
    expect(
      statuses(
        customerStatusHistory([
          h('pending_payment'),
          h('paid'),
          h('preparing'),
          h('out_for_delivery'),
          h('preparing', 'revert'),
          h('paid', 'revert'),
          h('preparing'),
          h('cancelled'),
        ]),
      ),
    ).toEqual(['pending_payment', 'paid', 'preparing', 'cancelled']);
    // Entries without a type (before M5.1) are changes.
    expect(statuses(customerStatusHistory([{ status: 'paid' as OrderStatus }]))).toEqual(['paid']);
  });
});
