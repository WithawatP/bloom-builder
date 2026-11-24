// `pnpm --filter api seed` — fills the database in MONGODB_URI with demo data. Safe to re-run.
// `pnpm --filter api seed -- --reset-catalog` first removes the seed-owned flowers, lots and
// options (e.g. after the demo catalog changed); admin-created catalog rows are kept.
// `pnpm --filter api seed -- --demo-orders` also adds demo customers and ~2 orders a day over the
// last 30 days in every status (test databases; a dev one only with --confirm-dev-database; once
// per database) for the back office. `pnpm --filter api cleanup:demo` removes them.
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AppModule } from '../app.module';
import { assertDemoOrdersAllowed, CONFIRM_DEV_FLAG, seedDemoOrders } from './demo-orders';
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
    const demoOrders = process.argv.includes('--demo-orders');
    const confirmDev = process.argv.includes(CONFIRM_DEV_FLAG);
    // Refuse before seeding anything, not halfway.
    if (demoOrders) assertDemoOrdersAllowed(process.env.NODE_ENV, connection.name, { confirmDev });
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
    if (demoOrders) {
      const demo = await seedDemoOrders(app, {
        customerEmail: env.SEED_CUSTOMER_EMAIL,
        customerPassword: env.SEED_CUSTOMER_PASSWORD,
        adminEmail: env.SEED_ADMIN_EMAIL,
        confirmDev,
      });
      logger.log(
        demo.skipped
          ? 'demo orders already present — nothing added'
          : `demo orders: ${demo.created} orders (${Object.entries(demo.byStatus)
              .map(([s, n]) => `${s} ${n}`)
              .join(
                ', ',
              )}), ${demo.customers} new demo customers (password = SEED_CUSTOMER_PASSWORD)`,
      );
    }
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  new Logger('Seed').error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
