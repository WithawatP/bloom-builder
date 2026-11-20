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
