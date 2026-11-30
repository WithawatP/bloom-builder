// Checkout and orders (M4). Source: docs/SPEC.md §2 `orders`, §3 FIFO, §4 pricing, §5 payment, §9.
//
// The web sends the bouquet as the builder holds it (stems with slots, paper, ribbon) plus the
// delivery details and a WebP (or PNG) snapshot. The api re-validates everything, recomputes the price with
// the shared pricing function (CLAUDE.md rule 2), reserves stems FIFO by lot and creates a
// `pending_payment` order that lives RESERVATION_TTL_MINUTES unless it is paid.
import { z } from 'zod';
import { deliveryProvinceSchema } from './address';
import {
  isoDateSchema,
  isoDateTimeSchema,
  localizedTextSchema,
  objectIdSchema,
  satangSchema,
} from './common';
import {
  CARD_MESSAGE_MAX,
  DELIVERY_MAX_DAYS_AHEAD,
  DELIVERY_MIN_DAYS_AHEAD,
  DELIVERY_SLOTS,
  ORDER_NO_PREFIX,
  SNAPSHOT_MAX_BYTES,
} from './constants';
import { addDays, type IsoDate, isIsoDate, todayInBusinessTz } from './dates';
import { presetStemsSchema, slotIndexSchema } from './preset';

export const ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'preparing',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'expired',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const orderStatusSchema = z.enum(ORDER_STATUSES);

/**
 * Statuses a customer sees in their history (CLAUDE.md rule 5): `pending_payment` is a temporary
 * reservation and `expired` never became an order.
 */
export const CUSTOMER_ORDER_STATUSES = [
  'paid',
  'preparing',
  'out_for_delivery',
  'delivered',
  'cancelled',
] as const satisfies readonly OrderStatus[];

export function isCustomerVisibleStatus(status: OrderStatus): boolean {
  return (CUSTOMER_ORDER_STATUSES as readonly OrderStatus[]).includes(status);
}

/**
 * Admin status flow (M5): one step forward at a time. Cancelling is allowed from paid/preparing
 * only; it returns the stems to their lots and flags the payment for a manual refund.
 */
export const ORDER_STATUS_FLOW = [
  'paid',
  'preparing',
  'out_for_delivery',
  'delivered',
] as const satisfies readonly OrderStatus[];

/** The status an admin can move the order to next, or null at the end of the flow. */
export function nextOrderStatus(status: OrderStatus): OrderStatus | null {
  const i = (ORDER_STATUS_FLOW as readonly OrderStatus[]).indexOf(status);
  return i >= 0 && i < ORDER_STATUS_FLOW.length - 1 ? ORDER_STATUS_FLOW[i + 1]! : null;
}

/**
 * The status an admin can step the order back to (M5.1 "แก้ไขสถานะ"), or null. One step at a time,
 * never back to `pending_payment` (so not from `paid`), and a cancelled or expired order stays so.
 */
export function previousOrderStatus(status: OrderStatus): OrderStatus | null {
  const i = (ORDER_STATUS_FLOW as readonly OrderStatus[]).indexOf(status);
  return i >= 1 ? ORDER_STATUS_FLOW[i - 1]! : null;
}

/**
 * Kind of a statusHistory entry: `change` (checkout, payment, expiry, an admin's step forward or
 * cancel) or `revert` (an admin stepped the status back; its `status` is the one it went back to).
 */
export const STATUS_ENTRY_TYPES = ['change', 'revert'] as const;
export type StatusEntryType = (typeof STATUS_ENTRY_TYPES)[number];

/**
 * The history a customer sees (M5.1): it follows the current status and never shows a revert.
 * Replays the entries — a revert to S drops what came after the last S — so an order stepped back
 * from out_for_delivery to preparing reads pending_payment → paid → preparing.
 */
export function customerStatusHistory<T extends { status: OrderStatus; type?: StatusEntryType }>(
  history: readonly T[],
): T[] {
  const kept: T[] = [];
  for (const entry of history) {
    if (entry.type !== 'revert') {
      kept.push(entry);
      continue;
    }
    const last = kept.findLastIndex((e) => e.status === entry.status);
    if (last >= 0) kept.length = last + 1;
  }
  return kept;
}

export const CANCELLABLE_ORDER_STATUSES = [
  'paid',
  'preparing',
] as const satisfies readonly OrderStatus[];

export function isCancellableStatus(status: OrderStatus): boolean {
  return (CANCELLABLE_ORDER_STATUSES as readonly OrderStatus[]).includes(status);
}

/** Orders that count as sales on the dashboard: paid and later, not cancelled. */
export const SALES_ORDER_STATUSES = ORDER_STATUS_FLOW;

export const PAYMENT_PROVIDERS = ['stripe', 'mock'] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = ['pending', 'succeeded', 'failed', 'canceled'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * `manual_required`: money was taken but the order will not be delivered — cancelled by an admin,
 * or paid after it had expired (docs/SPEC.md §5). Refunding through Stripe is M7; until then an
 * admin refunds by hand and marks it `refunded`.
 */
export const REFUND_STATUSES = ['none', 'manual_required', 'refunded'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const deliverySlotSchema = z.enum(DELIVERY_SLOTS);

export interface DeliveryDateWindow {
  /** Tomorrow in Asia/Bangkok. */
  min: IsoDate;
  /** Today + DELIVERY_MAX_DAYS_AHEAD. */
  max: IsoDate;
}

export function deliveryDateWindow(now: Date = new Date()): DeliveryDateWindow {
  const today = todayInBusinessTz(now);
  return {
    min: addDays(today, DELIVERY_MIN_DAYS_AHEAD),
    max: addDays(today, DELIVERY_MAX_DAYS_AHEAD),
  };
}

/** Every deliverable date, earliest first (DELIVERY_MAX_DAYS_AHEAD − MIN + 1 of them). */
export function deliveryDates(now: Date = new Date()): IsoDate[] {
  const { min } = deliveryDateWindow(now);
  return Array.from({ length: DELIVERY_MAX_DAYS_AHEAD - DELIVERY_MIN_DAYS_AHEAD + 1 }, (_, i) =>
    addDays(min, i),
  );
}

export function isDeliveryDateAllowed(date: string, now: Date = new Date()): boolean {
  if (!isIsoDate(date)) return false;
  const { min, max } = deliveryDateWindow(now);
  return date >= min && date <= max; // YYYY-MM-DD compares lexically
}

/** `BB-20261121-0007` for the 7th order created on 21 Nov 2026 (Asia/Bangkok). */
export function formatOrderNo(date: IsoDate, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 9999) {
    throw new RangeError(`Order sequence must be 1–9999, got ${sequence}`);
  }
  return `${ORDER_NO_PREFIX}-${date.replaceAll('-', '')}-${String(sequence).padStart(4, '0')}`;
}

export const ORDER_NO_PATTERN = /^BB-\d{8}-\d{4}$/;

const SNAPSHOT_DATA_URL = /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Longest base64 data URL whose decoded image fits SNAPSHOT_MAX_BYTES. */
export const SNAPSHOT_MAX_DATA_URL_LENGTH =
  'data:image/webp;base64,'.length + Math.ceil(SNAPSHOT_MAX_BYTES / 3) * 4;

/** WebP or PNG data URL. Size and dimensions (≤ SNAPSHOT_SIZE_PX) are checked by the api. */
export const snapshotImageSchema = z
  .string()
  .max(SNAPSHOT_MAX_DATA_URL_LENGTH)
  .regex(SNAPSHOT_DATA_URL, 'Expected a WebP or PNG data URL');

/** Card message: trimmed, at most CARD_MESSAGE_MAX characters (UTF-16 code units, as `.length`). */
export const cardMessageSchema = z.string().trim().max(CARD_MESSAGE_MAX);

/**
 * POST /checkout. Deliberately not strict: fields the api does not read — a price the web
 * computed, for one — are dropped, never trusted (CLAUDE.md rule 2).
 */
export const checkoutRequestSchema = z.object({
  stems: presetStemsSchema,
  paperId: objectIdSchema,
  ribbonId: objectIdSchema,
  addressId: objectIdSchema,
  deliveryDate: isoDateSchema,
  deliverySlot: deliverySlotSchema,
  cardMessage: cardMessageSchema.optional(),
  snapshotImage: snapshotImageSchema,
  /** The preset the bouquet was ordered from ("order this bouquet"), kept for information. */
  sourcePresetId: objectIdSchema.optional(),
});
export type CheckoutRequest = z.input<typeof checkoutRequestSchema>;

export const checkoutResponseSchema = z.object({
  orderId: objectIdSchema,
  orderNo: z.string(),
  provider: z.enum(PAYMENT_PROVIDERS),
  /** Mock: id for POST /payments/mock/:id/succeed|fail. null with Stripe. */
  mockPaymentId: z.string().nullable(),
  totalSatang: satangSchema,
  /** The stems are held until then; unpaid, the order expires and they go back to their lots. */
  reservationExpiresAt: isoDateTimeSchema,
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;

/** One entry of `details` for CHECKOUT_OUT_OF_STOCK. */
export const stockShortageSchema = z.object({
  flowerId: objectIdSchema,
  name: localizedTextSchema(100),
  /** Stems of it in the bouquet. */
  needed: z.int().positive(),
  /** Stems still fresh on the delivery date (0 when sold out). */
  available: z.int().nonnegative(),
});
export type StockShortage = z.infer<typeof stockShortageSchema>;

export const orderStemSchema = z.object({
  flowerId: objectIdSchema,
  name: localizedTextSchema(100),
  colorHex: z.string(),
  unitPriceSatang: satangSchema,
  slot: slotIndexSchema,
});
export type OrderStem = z.infer<typeof orderStemSchema>;

export const orderOptionSchema = z.object({
  optionId: objectIdSchema,
  name: localizedTextSchema(100),
  colorHex: z.string(),
  priceSatang: satangSchema,
});
export type OrderOption = z.infer<typeof orderOptionSchema>;

export const orderPricingSchema = z.object({
  stemsSatang: satangSchema,
  paperSatang: satangSchema,
  ribbonSatang: satangSchema,
  arrangementSatang: satangSchema,
  deliverySatang: satangSchema,
  totalSatang: satangSchema,
});

export const orderAddressSchema = z.object({
  label: z.string(),
  recipientName: z.string(),
  recipientPhone: z.string(),
  line1: z.string(),
  subdistrict: z.string(),
  district: z.string(),
  province: deliveryProvinceSchema,
  postcode: z.string(),
  note: z.string().nullable(),
});
export type OrderAddress = z.infer<typeof orderAddressSchema>;

/**
 * The PromptPay QR code of a `pending_payment` order (M7.1), shown on our own order page instead
 * of Stripe's hosted page. Stripe's links come from the PaymentIntent's
 * `next_action.promptpay_display_qr_code`; the api keeps the links, never the image.
 *
 * `testMode` (Stripe test key `sk_test_`, or the mock provider): a test QR cannot be paid from a
 * banking app, so the web draws its own QR of `hostedInstructionsUrl` (a phone camera opens the
 * provider's test page, which has the "simulate scan" button) and offers the same link as a button.
 * Live: the web shows Stripe's image (`imageUrlSvg`, `imageUrlPng` to save).
 */
export const paymentQrSchema = z.object({
  imageUrlPng: z.string().nullable(),
  imageUrlSvg: z.string().nullable(),
  /** Stripe's hosted instructions page, or the mock provider's test page on the api. */
  hostedInstructionsUrl: z.string(),
  /** When the QR stops working, if the provider says (Stripe usually does not). */
  expiresAt: isoDateTimeSchema.nullable(),
  testMode: z.boolean(),
});
export type PaymentQr = z.infer<typeof paymentQrSchema>;

export const orderStatusEntrySchema = z.object({
  status: orderStatusSchema,
  at: isoDateTimeSchema,
});

/** GET /me/orders/:id — the order as it was bought (snapshot), not today's catalog. */
export const orderSchema = z.object({
  id: objectIdSchema,
  orderNo: z.string(),
  status: orderStatusSchema,
  stems: z.array(orderStemSchema),
  paper: orderOptionSchema,
  ribbon: orderOptionSchema,
  pricing: orderPricingSchema,
  delivery: z.object({
    address: orderAddressSchema,
    date: isoDateSchema,
    slot: deliverySlotSchema,
    cardMessage: z.string().nullable(),
  }),
  snapshotImageUrl: z.string().nullable(),
  sourcePresetId: objectIdSchema.nullable(),
  payment: z.object({
    provider: z.enum(PAYMENT_PROVIDERS),
    status: z.enum(PAYMENT_STATUSES),
    paidAt: isoDateTimeSchema.nullable(),
    /** Only while `pending_payment`, once the provider has given one; null otherwise. */
    qr: paymentQrSchema.nullable(),
  }),
  reservationExpiresAt: isoDateTimeSchema,
  statusHistory: z.array(orderStatusEntrySchema),
  createdAt: isoDateTimeSchema,
});
export type Order = z.infer<typeof orderSchema>;

export const orderSummarySchema = z.object({
  id: objectIdSchema,
  orderNo: z.string(),
  status: orderStatusSchema,
  deliveryDate: isoDateSchema,
  deliverySlot: deliverySlotSchema,
  totalSatang: satangSchema,
  stemCount: z.int().positive(),
  snapshotImageUrl: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type OrderSummary = z.infer<typeof orderSummarySchema>;

/** GET /me/orders — paid and later only, in the order of `?sort=` (newest first by default). */
export const orderListSchema = z.array(orderSummarySchema);

/** Order history sort (M4.3): placed date, newest/oldest first, or total, highest/lowest first. */
export const ORDER_SORTS = ['newest', 'oldest', 'price_desc', 'price_asc'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];
export const DEFAULT_ORDER_SORT: OrderSort = 'newest';

/** GET /me/orders?sort=newest|oldest|price_desc|price_asc (default newest). */
export const orderListQuerySchema = z.object({
  sort: z.enum(ORDER_SORTS).default(DEFAULT_ORDER_SORT),
});
export type OrderListQuery = z.input<typeof orderListQuerySchema>;
