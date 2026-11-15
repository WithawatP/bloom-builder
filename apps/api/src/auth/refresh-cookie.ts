import type { CookieOptions, Request, Response } from 'express';
import type { NodeEnv } from '../config/env';

export const REFRESH_COOKIE = 'bb_refresh';
/** The cookie is only sent to /auth/refresh and /auth/logout. */
export const REFRESH_COOKIE_PATH = '/auth';

/**
 * httpOnly so scripts can't read it. In production the web (Vercel) and api (Render/Railway) are
 * on different sites, so the cookie must be SameSite=None + Secure; locally localhost:3000 →
 * localhost:4000 is same-site, so Lax works over plain http.
 */
function baseOptions(nodeEnv: NodeEnv): CookieOptions {
  const production = nodeEnv === 'production';
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'lax',
    path: REFRESH_COOKIE_PATH,
  };
}

export function setRefreshCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  nodeEnv: NodeEnv,
): void {
  res.cookie(REFRESH_COOKIE, token, { ...baseOptions(nodeEnv), expires: expiresAt });
}

export function clearRefreshCookie(res: Response, nodeEnv: NodeEnv): void {
  res.clearCookie(REFRESH_COOKIE, baseOptions(nodeEnv));
}

export function readRefreshCookie(req: Request): string | undefined {
  const value: unknown = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
