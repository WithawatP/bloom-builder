// Business limits and fixed values. Source: docs/SPEC.md §1.
// Never hardcode these elsewhere — import them from `@bloom-builder/shared`.

export const MAX_STEMS_PER_BOUQUET = 6;
export const MAX_PRESETS_PER_USER = 5;
export const ARRANGEMENT_FEE_SATANG = 10_000; // 100 บาท
export const RESERVATION_TTL_MINUTES = 15;
export const DELIVERY_PROVINCES = ['bangkok', 'pathum_thani'] as const;
export const DELIVERY_SLOTS = ['09-12', '12-15', '15-18'] as const;
export const CARD_MESSAGE_MAX = 150;

export type DeliveryProvince = (typeof DELIVERY_PROVINCES)[number];
export type DeliverySlot = (typeof DELIVERY_SLOTS)[number];

export const LOCALES = ['th', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'th';
