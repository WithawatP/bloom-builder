// `pnpm --filter api seed` — fills the database in MONGODB_URI with demo data. Safe to re-run.
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AppModule } from '../app.module';
import { readSeedEnv, runSeed } from './seed';

async function main(): Promise<void> {
  const logger = new Logger('Seed');
  // ConfigModule (inside AppModule) loads .env into process.env.
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const env = readSeedEnv(process.env);
    const connection = app.get<Connection>(getConnectionToken());
    await connection.asPromise();
    await Promise.all(Object.values(connection.models).map((model) => model.createIndexes()));

    const summary = await runSeed(app, env);
    logger.log(
      `done — inserted ${summary.inserted} new documents. Totals: ${summary.flowers} flowers, ` +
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
