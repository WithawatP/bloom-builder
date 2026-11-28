import type { Server } from 'node:http';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp } from './app.setup';
import type { Env } from './config/env';

async function bootstrap(): Promise<void> {
  // rawBody: the Stripe webhook verifies its signature on the exact bytes received.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  setupApp(app);

  const port = app.get<ConfigService<Env, true>>(ConfigService).get('PORT', { infer: true });
  await app.listen(port);
  // Node closes an idle keep-alive connection after 5 s; a client (a proxy, Playwright) reusing it
  // at that moment gets ECONNRESET. Keep connections longer than common clients and proxies do.
  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  Logger.log(`API listening on http://localhost:${port}`, 'Bootstrap');
}

void bootstrap();
