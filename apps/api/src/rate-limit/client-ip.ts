import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** Sent by the web proxy (apps/web/proxy.ts, M7) with every request it forwards. */
export const PROXY_CLIENT_IP_HEADER = 'x-bb-client-ip';
export const PROXY_SECRET_HEADER = 'x-bb-proxy-secret';

const proxiedIps = new WeakMap<Request, string>();

/** Constant-time comparison of two secrets of any length. */
export function secretsMatch(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Behind the web proxy every request reaches the api from the proxy's address, so `req.ip` would
 * put all customers in one rate-limit bucket. The proxy names the caller in `x-bb-client-ip`; it is
 * believed only next to the right `x-bb-proxy-secret` (PROXY_SECRET), so a client calling the api
 * directly cannot pick its own IP. Without PROXY_SECRET the headers are ignored.
 */
export function proxyClientIp(secret: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const given = req.get(PROXY_SECRET_HEADER);
    const ip = req.get(PROXY_CLIENT_IP_HEADER)?.trim();
    if (secret !== '' && given && ip && secretsMatch(given, secret)) proxiedIps.set(req, ip);
    next();
  };
}

/**
 * The caller's IP for rate limits: the one the web proxy vouched for, else `req.ip`. `trust proxy`
 * (app.setup.ts) makes `req.ip` the client address behind the host's proxy; without it, a forged
 * X-Forwarded-For is ignored.
 */
export function clientIp(req: Request): string {
  const ip = proxiedIps.get(req) ?? req.ip ?? req.socket.remoteAddress ?? 'unknown';
  return ip.replace(/^::ffff:/, '');
}
