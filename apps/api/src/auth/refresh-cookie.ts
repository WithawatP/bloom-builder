import type { CookieOptions, Request, Response } from 'express';
import type { Env } from '../config/env';

export const REFRESH_COOKIE = 'bb_refresh';
/** The cookie is only sent to /auth/refresh and /auth/logout (under WEB_PROXY_PATH when proxied). */
export const REFRESH_COOKIE_PATH = '/auth';

export type RefreshCookieEnv = Pick<Env, 'NODE_ENV' | 'WEB_PROXY_PATH'>;

/**
 * httpOnly so scripts can't read it; Secure in production.
 *
 * - Behind the web proxy (WEB_PROXY_PATH=/api, the production setup, M7): the browser talks only to
 *   the web's origin, so the cookie is first-party — SameSite=Lax, path `/api/auth`. Browsers that
 *   block third-party cookies (Safari, Chrome's tracking protection) keep it, and a cross-site form
 *   can't send it.
 * - Direct (no proxy): web and api on different sites need SameSite=None in production; locally
 *   localhost:3000 → localhost:4000 is same-site, so Lax works over plain http.
 */
export function refreshCookieOptions(env: RefreshCookieEnv): CookieOptions {
  const production = env.NODE_ENV === 'production';
  const proxied = env.WEB_PROXY_PATH !== '';
  return {
    httpOnly: true,
    secure: production,
    sameSite: production && !proxied ? 'none' : 'lax',
    path: `${env.WEB_PROXY_PATH}${REFRESH_COOKIE_PATH}`,
  };
}

export function setRefreshCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  env: RefreshCookieEnv,
): void {
  res.cookie(REFRESH_COOKIE, token, { ...refreshCookieOptions(env), expires: expiresAt });
}

export function clearRefreshCookie(res: Response, env: RefreshCookieEnv): void {
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions(env));
}

export function readRefreshCookie(req: Request): string | undefined {
  const value: unknown = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
