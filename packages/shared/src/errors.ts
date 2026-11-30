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
  /**
   * Right password, but the email address was never confirmed (403, M5.2). `details` is
   * `{ email }`; the web offers to send the link again.
   */
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  /**
   * An email link (confirm email / reset password) that cannot be used (400, M5.2). `details` is
   * `{ reason: 'expired' | 'used' | 'unknown', email? }` — `email` when a new link can be sent.
   */
  AUTH_LINK_INVALID: 'AUTH_LINK_INVALID',
  /** Too many attempts (429, M5.2). `details` is `{ retryAfterSeconds }`; also a Retry-After header. */
  RATE_LIMITED: 'RATE_LIMITED',
  /** The email provider refused or could not be reached (502, M5.2). Nothing else changed. */
  EMAIL_DELIVERY_FAILED: 'EMAIL_DELIVERY_FAILED',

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
  /**
   * The snapshot could not be stored (503), e.g. a Vercel Blob store created with Private access
   * (it must be Public). Nothing was reserved; the api logs what to fix.
   */
  SNAPSHOT_STORAGE_UNAVAILABLE: 'SNAPSHOT_STORAGE_UNAVAILABLE',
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

  // Team (M5.2)
  /**
   * An invitation link that cannot be used (400). `details` is
   * `{ reason: 'expired' | 'used' | 'revoked' | 'unknown' }`.
   */
  INVITE_INVALID: 'INVITE_INVALID',
  /** Signed in with another email than the invitation's (403). `details` is `{ email }`. */
  INVITE_EMAIL_MISMATCH: 'INVITE_EMAIL_MISMATCH',
  /** Inviting someone who is already an admin (409). */
  INVITE_ALREADY_ADMIN: 'INVITE_ALREADY_ADMIN',
  /** An admin cannot remove their own admin role (400). */
  ADMIN_SELF_REMOVE: 'ADMIN_SELF_REMOVE',
  /** Removing that admin would leave the shop without an active admin (409). */
  ADMIN_LAST: 'ADMIN_LAST',
  /**
   * The owner's account (OWNER_EMAIL) is always an active admin: it cannot be removed from the
   * team, disabled or invited again (403).
   */
  OWNER_PROTECTED: 'OWNER_PROTECTED',
  /** Only the owner (OWNER_EMAIL) may do this, e.g. delete a customer account (403). */
  OWNER_ONLY: 'OWNER_ONLY',
  /** That account is an admin: remove the admin role first (403). */
  ACCOUNT_IS_ADMIN: 'ACCOUNT_IS_ADMIN',
  /**
   * The account still has orders in progress — awaiting payment, not yet delivered, or owed a
   * refund (409). `details` is `{ orders: { orderNo, status }[] }`.
   */
  ACCOUNT_HAS_OPEN_ORDERS: 'ACCOUNT_HAS_OPEN_ORDERS',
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
