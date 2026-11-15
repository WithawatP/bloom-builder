import { DEFAULT_LOCALE, LOCALES } from '@bloom-builder/shared';
import { defineRouting } from 'next-intl/routing';

// URLs are always prefixed: /th/..., /en/... (docs/SPEC.md §8).
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'always',
});
