// Back office (M5). Source: docs/SPEC.md §8 (admin pages + dashboard), §9 /admin/*.
// Every route here is `@Auth('admin')`. Catalog CRUD schemas (flowers, lots, options, delivery
// zones) live next to their resources; this file holds what only the back office reads or sends.
import { z } from 'zod';
import { addressSchema, deliveryProvinceSchema } from './address';
import {
  booleanQuerySchema,
  isoDateSchema,
  isoDateTimeSchema,
  localizedTextSchema,
  objectIdSchema,
  phoneSchema,
  satangSchema,
} from './common';
import { ADMIN_PAGE_SIZE } from './constants';
import { flowerSchema } from './flower';
import { optionTypeSchema } from './option';
import {
  deliverySlotSchema,
  orderSchema,
  orderStatusSchema,
  type ORDER_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  REFUND_STATUSES,
  STATUS_ENTRY_TYPES,
} from './order';
import { presetNameSchema, presetSchema, slotIndexSchema } from './preset';
import { localeSchema, userNameSchema, userRoleSchema } from './user';

// ---------- paging ----------

const pageQuerySchema = z.coerce.number().int().min(1).max(10_000).default(1);
/** Free-text search box: order number, email, name, phone… */
const searchQuerySchema = z.string().trim().max(100).optional();

/** `{ items, total, page, pageSize }` — ADMIN_PAGE_SIZE rows per page. */
export function pagedSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.int().nonnegative(),
    page: z.int().positive(),
    pageSize: z.int().positive(),
  });
}
export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export { ADMIN_PAGE_SIZE };

/**
 * Who someone is, in a list row. `deleted`: the account was deleted (M5.2) and its orders kept;
 * name and email are then empty and the web shows "deleted customer" without a link.
 */
export const adminPersonSchema = z.object({
  id: objectIdSchema,
  name: z.string(),
  email: z.string(),
  deleted: z.boolean(),
});
export type AdminPerson = z.infer<typeof adminPersonSchema>;

// ---------- orders ----------

/**
 * Sort of the orders list. `delivery_nearest` (default): upcoming deliveries first, soonest first,
 * then past ones, most recent first — the order the shop works through.
 */
export const ADMIN_ORDER_SORTS = [
  'delivery_nearest',
  'delivery_asc',
  'delivery_desc',
  'newest',
] as const;
export type AdminOrderSort = (typeof ADMIN_ORDER_SORTS)[number];

/**
 * GET /admin/orders. Without `status` (or `needsRefund`) the list leaves out `pending_payment` and
 * `expired` — reservations that never became orders; filter by them to see them.
 */
export const adminOrderListQuerySchema = z.object({
  status: orderStatusSchema.optional(),
  deliveryDate: isoDateSchema.optional(),
  province: deliveryProvinceSchema.optional(),
  /** Order number (or part of it) or the customer's email. */
  q: searchQuerySchema,
  /** Only orders whose money must be given back (cancelled, or paid after they expired). */
  needsRefund: booleanQuerySchema.optional(),
  customerId: objectIdSchema.optional(),
  sort: z.enum(ADMIN_ORDER_SORTS).default('delivery_nearest'),
  page: pageQuerySchema,
});
export type AdminOrderListQuery = z.input<typeof adminOrderListQuerySchema>;

export const adminOrderSummarySchema = z.object({
  id: objectIdSchema,
  orderNo: z.string(),
  status: orderStatusSchema,
  customer: adminPersonSchema,
  deliveryDate: isoDateSchema,
  deliverySlot: deliverySlotSchema,
  province: deliveryProvinceSchema,
  totalSatang: satangSchema,
  stemCount: z.int().nonnegative(),
  snapshotImageUrl: z.string().nullable(),
  /** Money was taken but must go back (refundStatus `manual_required`). */
  needsRefund: z.boolean(),
  /** Paid after the reservation had expired (docs/SPEC.md §5): the order is `expired`. */
  paidAfterExpiry: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type AdminOrderSummary = z.infer<typeof adminOrderSummarySchema>;
export const adminOrderPageSchema = pagedSchema(adminOrderSummarySchema);
export type AdminOrderPage = z.infer<typeof adminOrderPageSchema>;

/** Who moved an order: `customer`, `payment`, `system` (expiry job) or `admin`. */
export const STATUS_ACTOR_KINDS = ['customer', 'payment', 'system', 'admin'] as const;

export const adminStatusEntrySchema = z.object({
  status: orderStatusSchema,
  at: isoDateTimeSchema,
  by: z.enum(STATUS_ACTOR_KINDS),
  /** The admin's name when `by` is `admin`. */
  byName: z.string().nullable(),
  /** `revert`: an admin stepped the order back to `status` (M5.1); hidden from the customer. */
  type: z.enum(STATUS_ENTRY_TYPES),
  /** Why: a cancel or revert reason. */
  note: z.string().nullable(),
});
export type AdminStatusEntry = z.infer<typeof adminStatusEntrySchema>;

export const adminLotAllocationSchema = z.object({
  lotId: objectIdSchema,
  flowerId: objectIdSchema,
  qty: z.int().positive(),
  /** null when the lot was deleted since. */
  receivedAt: isoDateTimeSchema.nullable(),
  expiresAt: isoDateSchema.nullable(),
});
export type AdminLotAllocation = z.infer<typeof adminLotAllocationSchema>;

/** GET /admin/orders/:id — the customer's order plus what only the shop sees. */
export const adminOrderSchema = orderSchema.extend({
  stems: z.array(
    orderSchema.shape.stems.element.extend({
      /** Today's modelKey of that flower, for the 3D view (null when the flower is gone). */
      modelKey: z.string().nullable(),
    }),
  ),
  customer: adminPersonSchema.extend({ phone: z.string().nullable() }),
  lotAllocations: z.array(adminLotAllocationSchema),
  statusHistory: z.array(adminStatusEntrySchema),
  payment: z.object({
    provider: z.enum(PAYMENT_PROVIDERS),
    status: z.enum(PAYMENT_STATUSES),
    paidAt: isoDateTimeSchema.nullable(),
    paymentIntentId: z.string().nullable(),
    refundStatus: z.enum(REFUND_STATUSES),
  }),
  needsRefund: z.boolean(),
  paidAfterExpiry: z.boolean(),
  cancelReason: z.string().nullable(),
});
export type AdminOrder = z.infer<typeof adminOrderSchema>;

export const ADMIN_TARGET_STATUSES = [
  'preparing',
  'out_for_delivery',
  'delivered',
  'cancelled',
] as const satisfies readonly (typeof ORDER_STATUSES)[number][];

export const ORDER_CANCEL_REASON_MAX = 300;

/**
 * PATCH /admin/orders/:id/status. `from` is the status the admin was looking at: the change only
 * applies while the order is still in it (two admins pressing at once → one wins, the other gets
 * 409 ORDER_STATUS_CONFLICT). Cancelling needs a reason.
 */
export const updateOrderStatusRequestSchema = z
  .strictObject({
    status: z.enum(ADMIN_TARGET_STATUSES),
    from: orderStatusSchema,
    reason: z.string().trim().min(1).max(ORDER_CANCEL_REASON_MAX).optional(),
  })
  .refine((v) => v.status !== 'cancelled' || v.reason !== undefined, {
    message: 'A reason is required to cancel an order',
    path: ['reason'],
  });
export type UpdateOrderStatusRequest = z.input<typeof updateOrderStatusRequestSchema>;

/**
 * PATCH /admin/orders/:id/revert (M5.1 "แก้ไขสถานะ"): one step back from `from` (see
 * `previousOrderStatus` — never to pending_payment, never out of cancelled/expired), with a reason.
 * Same conflict rule as a step forward: 409 ORDER_STATUS_CONFLICT when the order moved meanwhile.
 */
export const revertOrderStatusRequestSchema = z.strictObject({
  from: orderStatusSchema,
  reason: z.string().trim().min(1).max(ORDER_CANCEL_REASON_MAX),
});
export type RevertOrderStatusRequest = z.input<typeof revertOrderStatusRequestSchema>;

/** PATCH /admin/orders/:id/refund — the money was given back by hand (Stripe refunds are M7). */
export const markOrderRefundedRequestSchema = z.strictObject({
  refundStatus: z.literal('refunded'),
});
export type MarkOrderRefundedRequest = z.input<typeof markOrderRefundedRequestSchema>;

// ---------- flowers (list with stock figures) ----------

export const adminFlowerStockSchema = z.object({
  /** Sellable stock for a delivery tomorrow (docs/SPEC.md §3) — what the builder shows. */
  sellableTomorrow: z.int().nonnegative(),
  /** Stems left in lots whose last fresh day is within LOT_EXPIRING_SOON_DAYS. */
  expiringSoonQty: z.int().nonnegative(),
  expiringSoonLots: z.int().nonnegative(),
  /** Stems still sitting in lots that have expired (waste). */
  expiredLeftoverQty: z.int().nonnegative(),
  /** Earliest last fresh day among lots with stems left that have not expired. */
  nextExpiry: isoDateSchema.nullable(),
});
export type AdminFlowerStock = z.infer<typeof adminFlowerStockSchema>;

/** GET /admin/flowers — every flower with its stock figures. */
export const adminFlowerRowSchema = flowerSchema.extend({ stock: adminFlowerStockSchema });
export type AdminFlowerRow = z.infer<typeof adminFlowerRowSchema>;

// ---------- options ----------

/** POST /admin/options/reorder — every option of `type`, in the new order (sortOrder = index). */
export const reorderOptionsRequestSchema = z.strictObject({
  type: optionTypeSchema,
  ids: z.array(objectIdSchema).min(1).max(200),
});
export type ReorderOptionsRequest = z.input<typeof reorderOptionsRequestSchema>;

// ---------- customers ----------

export const ADMIN_CUSTOMER_SORTS = ['newest', 'oldest', 'spent_desc', 'orders_desc'] as const;
export type AdminCustomerSort = (typeof ADMIN_CUSTOMER_SORTS)[number];

/** Accounts that confirmed their email, or sign-ups still waiting (deleted after the TTL). */
export const ADMIN_CUSTOMER_VERIFICATIONS = ['verified', 'unverified'] as const;
export type AdminCustomerVerification = (typeof ADMIN_CUSTOMER_VERIFICATIONS)[number];

/**
 * GET /admin/customers — every account (admins too, so they show up with their role). Confirmed
 * accounts only unless `verification=unverified` (M5.2).
 */
export const adminCustomerListQuerySchema = z.object({
  /** Name, email or phone. */
  q: searchQuerySchema,
  role: userRoleSchema.optional(),
  disabled: booleanQuerySchema.optional(),
  verification: z.enum(ADMIN_CUSTOMER_VERIFICATIONS).default('verified'),
  sort: z.enum(ADMIN_CUSTOMER_SORTS).default('newest'),
  page: pageQuerySchema,
});
export type AdminCustomerListQuery = z.input<typeof adminCustomerListQuerySchema>;

export const adminCustomerSummarySchema = z.object({
  id: objectIdSchema,
  email: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  role: userRoleSchema,
  isDisabled: z.boolean(),
  /** The owner (OWNER_EMAIL): cannot be disabled. */
  isOwner: z.boolean(),
  /** False for a sign-up that has not opened its confirmation link yet (cannot sign in). */
  emailVerified: z.boolean(),
  /** When an unconfirmed sign-up is deleted automatically (TTL index); null once confirmed. */
  autoDeleteAt: isoDateTimeSchema.nullable(),
  /** Paid and later, not cancelled (the dashboard's sales). */
  orderCount: z.int().nonnegative(),
  totalSpentSatang: satangSchema,
  lastOrderAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type AdminCustomerSummary = z.infer<typeof adminCustomerSummarySchema>;
export const adminCustomerPageSchema = pagedSchema(adminCustomerSummarySchema);
export type AdminCustomerPage = z.infer<typeof adminCustomerPageSchema>;

/** GET /admin/customers/:id */
export const adminCustomerSchema = adminCustomerSummarySchema.extend({
  locale: localeSchema,
  addresses: z.array(addressSchema),
  /** Every order but pending reservations, newest first. */
  orders: z.array(adminOrderSummarySchema),
  presets: z.array(presetSchema),
  /** The signed-in admin is the owner, so may delete this account (M5.2). */
  viewerIsOwner: z.boolean(),
});
export type AdminCustomer = z.infer<typeof adminCustomerSchema>;

/**
 * DELETE /admin/customers/:id — owner only (OWNER_ONLY). Removes the account and everything
 * personal (profile, addresses, presets, sessions, email links); its orders stay, shown as a
 * deleted customer, with the delivery address they were placed with. Never the owner
 * (OWNER_PROTECTED) or another admin (ACCOUNT_IS_ADMIN), nor while an order is in progress
 * (ACCOUNT_HAS_OPEN_ORDERS).
 */
export const deleteCustomerResponseSchema = z.object({
  /** Orders kept without the account; 0 = nothing of the account is left. */
  ordersKept: z.int().nonnegative(),
});
export type DeleteCustomerResponse = z.infer<typeof deleteCustomerResponseSchema>;

export const openOrdersDetailsSchema = z.object({
  orders: z.array(z.object({ orderNo: z.string(), status: orderStatusSchema })),
});
export type OpenOrdersDetails = z.infer<typeof openOrdersDetailsSchema>;

/**
 * PATCH /admin/customers/:id. Disabling signs the account out everywhere at once (its sessions are
 * revoked; the access token is re-checked per request) and it cannot sign in again until enabled.
 * An admin cannot disable themselves (ADMIN_SELF_DISABLE); nobody can disable the owner (OWNER_PROTECTED).
 */
export const updateCustomerRequestSchema = z
  .strictObject({
    name: userNameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
    isDisabled: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateCustomerRequest = z.input<typeof updateCustomerRequestSchema>;

// ---------- presets ----------

/** GET /admin/presets — every customer's presets, most recently changed first. */
export const adminPresetListQuerySchema = z.object({
  customerId: objectIdSchema.optional(),
  /** Preset name or the owner's name/email. */
  q: searchQuerySchema,
  page: pageQuerySchema,
});
export type AdminPresetListQuery = z.input<typeof adminPresetListQuerySchema>;

const namedColorSchema = z.object({
  name: localizedTextSchema(100).nullable(),
  colorHex: z.string().nullable(),
});

export const adminPresetSchema = presetSchema.extend({
  owner: adminPersonSchema,
  /** The stems as they look today (null name/colour = the flower no longer exists). */
  stemDetails: z.array(
    namedColorSchema.extend({
      flowerId: objectIdSchema,
      slot: slotIndexSchema,
      modelKey: z.string().nullable(),
    }),
  ),
  paper: namedColorSchema,
  ribbon: namedColorSchema,
});
export type AdminPreset = z.infer<typeof adminPresetSchema>;
export const adminPresetPageSchema = pagedSchema(adminPresetSchema);
export type AdminPresetPage = z.infer<typeof adminPresetPageSchema>;

/** PATCH /admin/presets/:id — admins only rename (the bouquet is the customer's). */
export const updateAdminPresetRequestSchema = z.strictObject({ name: presetNameSchema });
export type UpdateAdminPresetRequest = z.input<typeof updateAdminPresetRequestSchema>;

// ---------- dashboard ----------

const salesFigureSchema = z.object({
  totalSatang: satangSchema,
  orders: z.int().nonnegative(),
});
export type SalesFigure = z.infer<typeof salesFigureSchema>;

const flowerRefSchema = z.object({
  flowerId: objectIdSchema,
  name: localizedTextSchema(100),
  colorHex: z.string(),
});

const lotRefSchema = flowerRefSchema.extend({
  lotId: objectIdSchema,
  expiresAt: isoDateSchema,
  quantityRemaining: z.int().nonnegative(),
});
export type DashboardLot = z.infer<typeof lotRefSchema>;

/**
 * GET /admin/dashboard — computed when asked (no cron: works the same on any host). Days are
 * Asia/Bangkok; sales are orders paid and later, not cancelled, by the day they were paid.
 */
export const dashboardSchema = z.object({
  today: isoDateSchema,
  sales: z.object({
    today: salesFigureSchema,
    last7Days: salesFigureSchema,
    last30Days: salesFigureSchema,
  }),
  /** DASHBOARD_SALES_DAYS days ending today, oldest first, days without sales included. */
  salesByDay: z.array(salesFigureSchema.extend({ date: isoDateSchema })),
  /** Every status, in ORDER_STATUSES order. */
  ordersByStatus: z.array(z.object({ status: orderStatusSchema, count: z.int().nonnegative() })),
  /** Most stems sold over the last DASHBOARD_SALES_DAYS days. */
  topFlowers: z.array(
    flowerRefSchema.extend({ stems: z.int().positive(), revenueSatang: satangSchema }),
  ),
  /** Flowers on sale with fewer than LOW_STOCK_STEMS sellable tomorrow, fewest first. */
  lowStock: z.array(flowerRefSchema.extend({ sellableTomorrow: z.int().nonnegative() })),
  /** Lots with stems left whose last fresh day is today … today + LOT_EXPIRING_SOON_DAYS. */
  expiringLots: z.array(lotRefSchema),
  /**
   * Waste: stems left in lots that expired during the last DASHBOARD_SALES_DAYS days, valued at
   * today's price per stem, plus stems written off by hand over the same days.
   */
  waste: z.object({
    stems: z.int().nonnegative(),
    valueSatang: satangSchema,
    lots: z.array(lotRefSchema),
    writtenOffStems: z.int().nonnegative(),
  }),
  newCustomers: z.object({
    last7Days: z.int().nonnegative(),
    last30Days: z.int().nonnegative(),
    recent: z.array(adminPersonSchema.extend({ createdAt: isoDateTimeSchema })),
  }),
  refunds: z.object({
    count: z.int().nonnegative(),
    totalSatang: satangSchema,
    recent: z.array(adminOrderSummarySchema),
  }),
});
export type Dashboard = z.infer<typeof dashboardSchema>;
