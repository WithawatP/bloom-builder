import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { type Env, webOrigins } from './config/env';
import { proxyClientIp } from './rate-limit/client-ip';
import { setupSwagger } from './swagger';

/**
 * App-wide wiring shared by main.ts and the e2e tests. Create the app with `{ rawBody: true }`
 * (Stripe webhook signatures).
 */
export function setupApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  app.enableCors({
    origin: webOrigins(config.get('WEB_ORIGIN', { infer: true })),
    credentials: true,
  });
  // Checkout carries an 800×800 PNG snapshot (≤ SNAPSHOT_MAX_BYTES, base64): above the 100 kB default.
  (app as NestExpressApplication).useBodyParser('json', { limit: '3mb' });
  app.use(cookieParser());
  // Rate limits key on the client IP (M5.2): behind Vercel's proxy trust one hop so `req.ip` is the
  // caller, not the proxy; locally only loopback proxies (none) are trusted. Requests forwarded by
  // the web proxy carry the customer's IP instead (M7, client-ip.ts).
  (app as NestExpressApplication).set(
    'trust proxy',
    config.get('NODE_ENV', { infer: true }) === 'production' ? 1 : 'loopback',
  );
  app.use(proxyClientIp(config.get('PROXY_SECRET', { infer: true })));
  app.useGlobalFilters(new ApiExceptionFilter());
  if (config.get('NODE_ENV', { infer: true }) !== 'production') setupSwagger(app);
  app.enableShutdownHooks();
}
