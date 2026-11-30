import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Connection } from 'mongoose';
import { CONFIRM_PRODUCTION_FLAG, runProductionSeed } from '../src/seed/production-seed';
import { SEED_DELIVERY_ZONES, SEED_FLOWERS, SEED_OPTIONS } from '../src/seed/seed-data';
import { createSeedContext } from '../src/seed/seed.module';

// M7: the production seed writes the catalog only, and only to a database named …-prod.
describe('seed:prod (e2e)', () => {
  const saved = { ...process.env };
  let replSet: MongoMemoryReplSet;
  const contexts: INestApplicationContext[] = [];

  async function contextOn(database: string) {
    process.env.MONGODB_URI = replSet.getUri(database);
    const app = await createSeedContext(join(__dirname, 'no-such.env'), ['error']);
    contexts.push(app);
    const connection = app.get<Connection>(getConnectionToken());
    await connection.asPromise();
    const count = (name: string) => connection.collection(name).countDocuments();
    /** Documents in every collection (Mongoose creates the empty collections on connect). */
    const documents = async () => {
      const names = (await connection.db!.listCollections().toArray()).map((c) => c.name);
      const counts = await Promise.all(names.map(count));
      return counts.reduce((a, b) => a + b, 0);
    };
    return { app, connection, count, documents };
  }

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    process.env.NODE_ENV = 'production';
  });

  afterAll(async () => {
    for (const app of contexts) await app.close();
    await replSet.stop();
    process.env = saved;
  });

  it('seeds flowers, lots, papers, ribbons and zones — no accounts, no orders — once', async () => {
    const { app, count } = await contextOn('bloom-builder-prod');
    const summary = await runProductionSeed(app, [CONFIRM_PRODUCTION_FLAG]);
    expect(summary).toMatchObject({
      database: 'bloom-builder-prod',
      flowers: SEED_FLOWERS.length,
      options: SEED_OPTIONS.length,
      deliveryZones: SEED_DELIVERY_ZONES.length,
    });
    expect(summary.lots).toBeGreaterThan(0);
    expect(await count('users')).toBe(0);
    expect(await count('orders')).toBe(0);

    const again = await runProductionSeed(app, [CONFIRM_PRODUCTION_FLAG]);
    expect(again.inserted).toBe(0);
    expect(await count('flowers')).toBe(SEED_FLOWERS.length);
  });

  it('writes nothing to a database that is not -prod, or without the flag', async () => {
    const dev = await contextOn('bloom-builder-dev');
    await expect(runProductionSeed(dev.app, [CONFIRM_PRODUCTION_FLAG])).rejects.toThrow(
      /ending in -prod/,
    );
    expect(await dev.documents()).toBe(0);

    const prod = await contextOn('shop-prod');
    await expect(runProductionSeed(prod.app, [])).rejects.toThrow(/--confirm-production/);
    expect(await prod.documents()).toBe(0);
  });
});
