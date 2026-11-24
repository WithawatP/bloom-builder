// Every API error response has this shape (CLAUDE.md rule 7).
// The web translates by `code`, so codes are stable identifiers — never change one in place.
// Every code needs a translation under `Errors` in apps/web/messages/{th,en}.json.

export const ErrorCode = {
  // Generic
  DB_UNAVAILABLE: 'DB_UNAVAILABLE',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  /** Authenticated, but the role may not use this route (403). */
  FORBIDDEN: 'FORBIDDEN',

  // Auth
  /** Wrong email or password on login (401). */
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  /** The account was disabled by an admin (403). */
  AUTH_ACCOUNT_DISABLED: 'AUTH_ACCOUNT_DISABLED',
  /** Missing, invalid or expired access token (401) — the web should call /auth/refresh once. */
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  /** Missing, invalid, expired or reused refresh token (401) — the user must log in again. */
  AUTH_REFRESH_INVALID: 'AUTH_REFRESH_INVALID',
  /** `currentPassword` does not match on PATCH /me/password (400). */
  AUTH_CURRENT_PASSWORD_INCORRECT: 'AUTH_CURRENT_PASSWORD_INCORRECT',
  /** Email already registered (409). */
  EMAIL_TAKEN: 'EMAIL_TAKEN',

  // Addresses
  /** Province is not one of DELIVERY_PROVINCES (400). */
  ADDRESS_PROVINCE_NOT_SERVED: 'ADDRESS_PROVINCE_NOT_SERVED',
  /**
   * The district or subdistrict is not part of the address's province (400). `details` is a
   * ValidationIssue[] naming the field. A province outside DELIVERY_PROVINCES is
   * ADDRESS_PROVINCE_NOT_SERVED instead.
   */
  ADDRESS_OUT_OF_AREA: 'ADDRESS_OUT_OF_AREA',
  /** The user already has MAX_ADDRESSES_PER_USER addresses (409). */
  ADDRESS_LIMIT_REACHED: 'ADDRESS_LIMIT_REACHED',

  // Admin catalog
  /** Flower slug already used, including by a soft-deleted flower (409). */
  FLOWER_SLUG_TAKEN: 'FLOWER_SLUG_TAKEN',
  /** Stems from this lot have already left it, so it cannot be deleted (409). */
  LOT_IN_USE: 'LOT_IN_USE',
  /** The new quantityReceived would be below what has already left the lot (409). */
  LOT_QUANTITY_BELOW_USED: 'LOT_QUANTITY_BELOW_USED',
  /** A delivery zone for this province already exists (409). */
  DELIVERY_ZONE_EXISTS: 'DELIVERY_ZONE_EXISTS',

  // Presets
  /** The user already has MAX_PRESETS_PER_USER presets (409). */
  PRESET_LIMIT: 'PRESET_LIMIT',
  /** Two stems of a preset in the same slot (400, field-level). */
  PRESET_SLOT_TAKEN: 'PRESET_SLOT_TAKEN',
  /**
   * A flower, paper or ribbon of the preset does not exist or is not sold (400). `details` is a
   * ValidationIssue[] naming the fields (`stems.0.flowerId`, `paperId`, `ribbonId`).
   */
  PRESET_UNKNOWN_ITEM: 'PRESET_UNKNOWN_ITEM',

  // Checkout & orders (M4)
  /**
   * A flower, paper or ribbon of the bouquet does not exist or is not sold (400). `details` is a
   * ValidationIssue[] naming the fields (`stems.0.flowerId`, `paperId`, `ribbonId`).
   */
  CHECKOUT_UNKNOWN_ITEM: 'CHECKOUT_UNKNOWN_ITEM',
  /** `addressId` is not one of the user's addresses (400). A closed province is DELIVERY_ZONE_CLOSED. */
  CHECKOUT_ADDRESS_INVALID: 'CHECKOUT_ADDRESS_INVALID',
  /**
   * The address is the user's, but delivery to its province is switched off for now (409, M5.1).
   * `details` is `{ province: DeliveryProvince }`; the web shows "ขณะนี้งดจัดส่งใน<จังหวัด>".
   */
  DELIVERY_ZONE_CLOSED: 'DELIVERY_ZONE_CLOSED',
  /** The delivery date is outside tomorrow … +DELIVERY_MAX_DAYS_AHEAD days (400). */
  CHECKOUT_DELIVERY_DATE_INVALID: 'CHECKOUT_DELIVERY_DATE_INVALID',
  /**
   * Not enough fresh stems for the delivery date (409). `details` is a StockShortage[]: which
   * flowers, how many the bouquet needs and how many are left. Nothing was reserved.
   */
  CHECKOUT_OUT_OF_STOCK: 'CHECKOUT_OUT_OF_STOCK',
  /** The snapshot is not a WebP/PNG data URL of at most SNAPSHOT_SIZE_PX² / SNAPSHOT_MAX_BYTES (400). */
  SNAPSHOT_INVALID: 'SNAPSHOT_INVALID',
  /** The payment provider (Stripe) failed; nothing was reserved (502). */
  PAYMENT_PROVIDER_ERROR: 'PAYMENT_PROVIDER_ERROR',
  /** Stripe webhook without a valid signature (400). */
  WEBHOOK_SIGNATURE_INVALID: 'WEBHOOK_SIGNATURE_INVALID',

  // Back office (M5)
  /**
   * The order is no longer in the status the admin saw (someone else moved it first) (409).
   * `details` is `{ current: OrderStatus }`.
   */
  ORDER_STATUS_CONFLICT: 'ORDER_STATUS_CONFLICT',
  /** That status cannot follow the order's status (one step forward, or cancel from paid/preparing) (400). */
  ORDER_TRANSITION_INVALID: 'ORDER_TRANSITION_INVALID',
  /** The order has no refund to settle (409). */
  ORDER_REFUND_NOT_REQUIRED: 'ORDER_REFUND_NOT_REQUIRED',
  /** Writing off more stems than are left in the lot (409). `details` is `{ remaining }`. */
  LOT_ADJUST_EXCEEDS_REMAINING: 'LOT_ADJUST_EXCEEDS_REMAINING',
  /** An admin cannot disable their own account (400). */
  ADMIN_SELF_DISABLE: 'ADMIN_SELF_DISABLE',
  /** The reorder list is not exactly the options of that type (400). */
  OPTION_REORDER_MISMATCH: 'OPTION_REORDER_MISMATCH',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const ERROR_CODES = Object.values(ErrorCode) as readonly ErrorCode[];

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

export interface ApiError {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

/**
 * One entry of `details` for VALIDATION_ERROR — and for field-level domain errors such as
 * ADDRESS_PROVINCE_NOT_SERVED (raised by the same request validation) or ADDRESS_OUT_OF_AREA.
 */
export interface ValidationIssue {
  /** Dot path of the offending field, e.g. `province` or `name.th`; empty for the whole body. */
  path: string;
  message: string;
  /** Domain error code attached to this field, when there is one. */
  code?: ErrorCode;
}

export function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}
