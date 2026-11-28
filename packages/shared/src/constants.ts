// Business limits and fixed values. Source: docs/SPEC.md §1.
// Never hardcode these elsewhere — import them from `@bloom-builder/shared`.

/**
 * The shop's name as customers see it (M5.4): header, tab titles, emails, admin. Lower case in
 * both languages. Internal names (package `@bloom-builder/*`, databases, cookie `bb_refresh`,
 * env vars, storage keys) keep "bloom-builder" / "bb".
 */
export const BRAND_NAME = 'manydokk';

/**
 * The logo at the top of every email (a PNG: Gmail shows no SVG), served by the web app under
 * WEB_ORIGIN. Size in CSS px; the file is drawn at 2× by `pnpm --filter web brand:logos`.
 */
export const BRAND_EMAIL_LOGO = { path: '/brand/logo-email.png', width: 160, height: 45 } as const;

export const MAX_STEMS_PER_BOUQUET = 6;
export const MAX_PRESETS_PER_USER = 5;
export const ARRANGEMENT_FEE_SATANG = 10_000; // 100 บาท
export const RESERVATION_TTL_MINUTES = 15;
export const DELIVERY_PROVINCES = ['bangkok', 'pathum_thani'] as const;
export const DELIVERY_SLOTS = ['09-12', '12-15', '15-18'] as const;
export const CARD_MESSAGE_MAX = 150;

/** Delivery dates run from tomorrow (Asia/Bangkok) to at most 14 days ahead (M4). */
export const DELIVERY_MIN_DAYS_AHEAD = 1;
export const DELIVERY_MAX_DAYS_AHEAD = 14;

/** `BB-YYYYMMDD-nnnn` — a per-day atomic counter, the date of the order in Asia/Bangkok. */
export const ORDER_NO_PREFIX = 'BB';

/**
 * Bouquet snapshot: WebP (PNG where the browser cannot encode WebP), at most 800×800 px and
 * 1.5 MB decoded (the api's hard limit, sized for the PNG fallback).
 */
export const SNAPSHOT_SIZE_PX = 800;
export const SNAPSHOT_MAX_BYTES = 1_500_000;
/** The browser encodes WebP at this quality, lowering it until the file fits SNAPSHOT_TARGET_BYTES. */
export const SNAPSHOT_WEBP_QUALITY = 0.85;
export const SNAPSHOT_TARGET_BYTES = 300_000;

export type DeliveryProvince = (typeof DELIVERY_PROVINCES)[number];
export type DeliverySlot = (typeof DELIVERY_SLOTS)[number];

export const LOCALES = ['th', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'th';

export const USER_ROLES = ['customer', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** `local` = email/password. `line` is reserved for a future LINE Login (not implemented). */
export const AUTH_PROVIDERS = ['local', 'line'] as const;
export type AuthProviderName = (typeof AUTH_PROVIDERS)[number];

export const OPTION_TYPES = ['paper', 'ribbon'] as const;
export type OptionType = (typeof OPTION_TYPES)[number];

// ---- back office (M5, docs/SPEC.md §8 admin) ----

/** A lot "expires soon" when its last fresh day is within this many days from today. */
export const LOT_EXPIRING_SOON_DAYS = 2;
/** A flower is "low on stock" when fewer stems than this are sellable tomorrow. */
export const LOW_STOCK_STEMS = 10;
/** Rows per page of the admin orders, customers and presets lists. */
export const ADMIN_PAGE_SIZE = 20;
/** The dashboard sales chart and "last 30 days" figures. */
export const DASHBOARD_SALES_DAYS = 30;
/** Best sellers on the dashboard. */
export const DASHBOARD_TOP_FLOWERS = 5;

/** Addresses are embedded in the user document, so their number is capped. */
export const MAX_ADDRESSES_PER_USER = 10;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// ---- email links (M5.2, docs/SPEC.md §2 `emailTokens` / `adminInvites`) ----

/** A sign-up must be confirmed from its email link before the account can sign in. */
export const EMAIL_VERIFY_TTL_HOURS = 24;
/** "Forgot password" links. */
export const PASSWORD_RESET_TTL_MINUTES = 60;
/** Back-office invitations. */
export const ADMIN_INVITE_TTL_DAYS = 7;
/** Accounts never confirmed are deleted this long after signing up (a TTL index). */
export const UNVERIFIED_ACCOUNT_TTL_DAYS = 7;

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

/**
 * Abuse limits (M5.2), counted in MongoDB so they hold across serverless instances. A request over
 * a limit gets 429 RATE_LIMITED with `details.retryAfterSeconds`.
 */
export const RATE_LIMITS = {
  /** POST /auth/login. */
  loginPerIp: { limit: 30, windowSeconds: 15 * 60 },
  loginPerEmail: { limit: 10, windowSeconds: 15 * 60 },
  /** POST /auth/register (new accounts). */
  registerPerIp: { limit: 10, windowSeconds: 60 * 60 },
  /**
   * Every email the shop sends to one address (sign-up, resend, forgot password, invitation):
   * one per minute and at most 5 an hour…
   */
  emailCooldown: { limit: 1, windowSeconds: 60 },
  emailPerAddress: { limit: 5, windowSeconds: 60 * 60 },
  /** …and at most 20 an hour asked for from one IP address. */
  emailPerIp: { limit: 20, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Business time zone for calendar dates (delivery dates, lot expiry dates).
 * Bangkok has no DST, so the offset is fixed.
 */
export const BUSINESS_TIME_ZONE = 'Asia/Bangkok';
export const BUSINESS_UTC_OFFSET_MINUTES = 7 * 60;

export function isDeliveryProvince(value: unknown): value is DeliveryProvince {
  return typeof value === 'string' && (DELIVERY_PROVINCES as readonly string[]).includes(value);
}
