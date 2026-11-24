import type { Request } from 'express';

/**
 * The caller's IP for rate limits. `trust proxy` (app.setup.ts) makes `req.ip` the client address
 * behind Render/Railway's proxy; without it, a forged X-Forwarded-For is ignored.
 */
export function clientIp(req: Request): string {
  return (req.ip ?? req.socket.remoteAddress ?? 'unknown').replace(/^::ffff:/, '');
}
