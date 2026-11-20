// `pnpm --filter api seed` — fills the database in MONGODB_URI with demo data. Safe to re-run.
// `pnpm --filter api seed -- --reset-catalog` first removes the seed-owned flowers, lots and
// options (e.g. after the demo catalog changed); admin-created catalog rows are kept.
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AppModule } from '../app.module';
import { readSeedEnv, runSeed } from './seed';
import { seedEnvSource } from './seed-env';

async function main(): Promise<void> {
  const logger = new Logger('Seed');
  // SEED_* come straight from apps/api/.env (ConfigModule only keeps the keys the app validates).
  // Read them before connecting so a missing value fails fast.
  const env = readSeedEnv(seedEnvSource());
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const connection = app.get<Connection>(getConnectionToken());
    await connection.asPromise();
    await Promise.all(Object.values(connection.models).map((model) => model.createIndexes()));

    const resetCatalog = process.argv.includes('--reset-catalog');
    const summary = await runSeed(app, env, { resetCatalog });
    logger.log(
      `done — ${resetCatalog ? `removed ${summary.removed} seed catalog documents, ` : ''}` +
        `inserted ${summary.inserted} new documents, switched off ${summary.retired} retired options. ` +
        `Totals: ${summary.flowers} flowers, ` +
        `${summary.lots} seed lots, ${summary.options} options, ${summary.deliveryZones} delivery zones, ` +
        `${summary.users} demo accounts (admin: ${env.SEED_ADMIN_EMAIL}, customer: ${env.SEED_CUSTOMER_EMAIL})`,
    );
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  new Logger('Seed').error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
