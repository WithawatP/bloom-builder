import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SchedulerRegistry } from '@nestjs/schedule';
import { AppModule } from './app.module';
import { setupApp } from './app.setup';

type RequestListener = (req: IncomingMessage, res: ServerResponse) => void;

/**
 * The api as a Vercel function (M7, `api/index.mjs`): one Nest app per function instance, built on
 * the first request and kept in module scope, so later invocations on the same instance reuse it —
 * and with it the Mongoose connection pool — instead of reconnecting to Atlas every time.
 *
 * Vercel runs it as an ES module (dist/serverless/index.mjs, scripts/build-serverless.mjs): its
 * Node refuses require() of the ESM-only @nestjs/*, which the CommonJS `nest build` output does.
 */
let app: Promise<RequestListener> | undefined;

async function createListener(): Promise<RequestListener> {
  // rawBody: the Stripe webhook verifies its signature on the exact bytes received.
  const nest = await NestFactory.create(AppModule, { rawBody: true });
  setupApp(nest);
  await nest.init();
  // No per-minute timers in a function that sleeps between requests: overdue reservations are
  // released lazily (ReservationsService) and by POST /internal/expire-reservations.
  const scheduler = nest.get(SchedulerRegistry);
  for (const job of scheduler.getCronJobs().values()) void job.stop();
  return nest.getHttpAdapter().getInstance() as RequestListener;
}

export function serverlessApp(): Promise<RequestListener> {
  app ??= createListener().catch((err: unknown) => {
    // A failed start (bad env, Atlas unreachable at boot) is retried by the next request.
    app = undefined;
    Logger.error(err instanceof Error ? err.message : String(err), 'Serverless');
    throw err;
  });
  return app;
}

export async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const listener = await serverlessApp();
  listener(req, res);
}
