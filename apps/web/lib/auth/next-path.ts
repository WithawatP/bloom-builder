import { LOCALES, type Locale } from '@bloom-builder/shared';
import { routes } from '../routes';

const LOCALE_PREFIX = new RegExp(`^/(${LOCALES.join('|')})(?=/|$)`);

/**
 * Validates the `?next=` redirect target after sign-in: same-site paths only (no `//evil`,
 * no `https://…`, no backslashes), without a locale prefix, never back to /login or /register.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(value, 'http://local.invalid');
  } catch {
    return null;
  }
  if (url.origin !== 'http://local.invalid') return null;
  const pathname = url.pathname.replace(LOCALE_PREFIX, '') || '/';
  if (pathname === routes.login || pathname === routes.register) return null;
  return `${pathname}${url.search}${url.hash}`;
}

/**
 * After signing in, the app switches to the language saved in the profile. Returns the locale to
 * navigate with, or undefined to keep the current one.
 */
export function postAuthLocale(
  profileLocale: Locale | null | undefined,
  currentLocale: string,
): Locale | undefined {
  if (!profileLocale || profileLocale === currentLocale) return undefined;
  return profileLocale;
}
