import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Connection } from 'mongoose';
import { validateEnv } from '../src/config/env';
import { seedDemoOrders } from '../src/seed/demo-orders';
import { readSeedEnv, runSeed } from '../src/seed/seed';
import { createSeedContext } from '../src/seed/seed.module';

// #6: a fresh clone has no Brevo account and no owner yet. The seed must run with MONGODB_URI and
// SEED_* only, as a development database would (NODE_ENV=development, where the api itself
// refuses to start without BREVO_API_KEY, EMAIL_FROM and OWNER_EMAIL).
describe('seed without email or owner settings (e2e)', () => {
  const EMAIL_KEYS = ['BREVO_API_KEY', 'EMAIL_FROM', 'OWNER_EMAIL'] as const;
  const saved = { ...process.env };
  let replSet: MongoMemoryReplSet;
  let app: INestApplicationContext | undefined;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    for (const key of EMAIL_KEYS) delete process.env[key];
    process.env.NODE_ENV = 'development';
    process.env.MONGODB_URI = replSet.getUri('bloom-builder-test');
  });

  afterAll(async () => {
    await app?.close();
    await replSet.stop();
    process.env = saved;
  });

  it('the api would refuse this environment', () => {
    expect(() => validateEnv({ ...process.env })).toThrow(/BREVO_API_KEY[\s\S]*OWNER_EMAIL/);
  });

  it('seeds the catalog, accounts and demo orders', async () => {
    // No .env file: only the variables above.
    app = await createSeedContext(join(__dirname, 'no-such.env'), ['error']);
    const connection = app.get<Connection>(getConnectionToken());
    await connection.asPromise();
    const env = readSeedEnv({
      SEED_ADMIN_EMAIL: 'admin@example.com',
      SEED_ADMIN_PASSWORD: 'admin-password-1',
      SEED_CUSTOMER_EMAIL: 'demo@example.com',
      SEED_CUSTOMER_PASSWORD: 'demo-password-1',
    });
    const summary = await runSeed(app, env);
    expect(summary.flowers).toBeGreaterThan(0);
    expect(summary.users).toBe(2);
    const demo = await seedDemoOrders(app, {
      customerEmail: env.SEED_CUSTOMER_EMAIL,
      customerPassword: env.SEED_CUSTOMER_PASSWORD,
      adminEmail: env.SEED_ADMIN_EMAIL,
      confirmDev: false,
    });
    expect(demo.created).toBeGreaterThan(0);
  });
});
