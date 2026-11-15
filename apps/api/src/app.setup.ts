import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { ApiExceptionFilter } from './common/api-exception.filter';
import type { Env } from './config/env';
import { setupSwagger } from './swagger';

/** App-wide wiring shared by main.ts and the e2e tests. */
export function setupApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  app.enableCors({ origin: config.get('WEB_ORIGIN', { infer: true }), credentials: true });
  app.use(cookieParser());
  app.useGlobalFilters(new ApiExceptionFilter());
  if (config.get('NODE_ENV', { infer: true }) !== 'production') setupSwagger(app);
  app.enableShutdownHooks();
}
