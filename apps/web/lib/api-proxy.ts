/**
 * The web serves the api under `/api` in production (M7): `/api/auth/refresh` is forwarded to
 * `${API_ORIGIN}/auth/refresh`. The browser only ever talks to the web's own origin, so the refresh
 * cookie (`bb_refresh`, path `/api/auth`) is first-party: browsers that block third-party cookies
 * keep it, and it can be SameSite=Lax. Header names match apps/api/src/rate-limit/client-ip.ts.
 */
export const API_PROXY_PREFIX = '/api';
export const PROXY_CLIENT_IP_HEADER = 'x-bb-client-ip';
export const PROXY_SECRET_HEADER = 'x-bb-proxy-secret';

export interface ApiProxyEnv {
  /** e.g. https://manydokk-api.vercel.app — unset: `/api` is not proxied (local development). */
  API_ORIGIN?: string;
  /** Shared with the api (PROXY_SECRET), which then trusts the client IP header for rate limits. */
  PROXY_SECRET?: string;
}

export interface ApiProxyTarget {
  url: URL;
  headers: Headers;
}

/** Where a `/api/...` request goes and with which headers, or null when it is not proxied. */
export function apiProxyTarget(
  url: URL,
  requestHeaders: Headers,
  env: ApiProxyEnv,
): ApiProxyTarget | null {
  const origin = env.API_ORIGIN?.trim().replace(/\/+$/, '');
  if (!origin) return null;
  if (url.pathname !== API_PROXY_PREFIX && !url.pathname.startsWith(`${API_PROXY_PREFIX}/`)) {
    return null;
  }
  const target = new URL(`${origin}${url.pathname.slice(API_PROXY_PREFIX.length) || '/'}`);
  target.search = url.search;

  const headers = new Headers(requestHeaders);
  // The api project is reached by its own host name: the web's Host would route back to the web.
  headers.delete('host');
  // Never pass on what a client sent itself under these names.
  headers.delete(PROXY_CLIENT_IP_HEADER);
  headers.delete(PROXY_SECRET_HEADER);
  // Vercel sets x-forwarded-for to the caller's address (a client cannot spoof it there).
  const ip =
    requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    requestHeaders.get('x-real-ip')?.trim();
  const secret = env.PROXY_SECRET?.trim();
  if (ip && secret) {
    headers.set(PROXY_CLIENT_IP_HEADER, ip);
    headers.set(PROXY_SECRET_HEADER, secret);
  }
  return { url: target, headers };
}
