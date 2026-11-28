import type { AuthResponse, CatalogResponse } from '@bloom-builder/shared';
import { addDays, startOfBusinessDay, todayInBusinessTz } from '@bloom-builder/shared';
import request from 'supertest';
import { cleanupDemoData, DEMO_CUSTOMER_EMAIL } from '../src/scripts/cleanup-demo';
import {
  assertDemoOrdersAllowed,
  DEMO_ORDER_NO,
  isTestDatabase,
  seedDemoOrders,
} from '../src/seed/demo-orders';
import { readSeedEnv, runSeed, type SeedEnv } from '../src/seed/seed';
import { SEED_FLOWERS, SEED_OPTIONS } from '../src/seed/seed-data';
import { closeTestApp, createTestApp, type TestContext } from './utils/test-app';

describe('seed (e2e)', () => {
  let ctx: TestContext;
  const env: SeedEnv = readSeedEnv({
    SEED_ADMIN_EMAIL: 'Admin@Example.com',
    SEED_ADMIN_PASSWORD: 'admin-password-1',
    SEED_CUSTOMER_EMAIL: 'demo@example.com',
    SEED_CUSTOMER_PASSWORD: 'demo-password-1',
  });

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  async function counts(): Promise<Record<string, number>> {
    const names = ['flowers', 'stockLots', 'options', 'deliveryZones', 'users'];
    const values = await Promise.all(
      names.map((name) => ctx.connection.collection(name).countDocuments()),
    );
    return Object.fromEntries(names.map((name, i) => [name, values[i] ?? 0]));
  }

  it('seeds the demo catalog and accounts, and re-running creates no duplicates', async () => {
    const first = await runSeed(ctx.app, env);
    expect(first).toMatchObject({
      flowers: SEED_FLOWERS.length,
      options: SEED_OPTIONS.length,
      deliveryZones: 2,
      users: 2,
    });
    expect(first.inserted).toBeGreaterThan(0);
    const before = await counts();
    expect(before).toMatchObject({
      flowers: SEED_FLOWERS.length,
      options: SEED_OPTIONS.length,
      deliveryZones: 2,
      users: 2,
    });
    expect(before.stockLots).toBeGreaterThanOrEqual(16);

    const second = await runSeed(ctx.app, env);
    expect(second.inserted).toBe(0);
    expect(await counts()).toEqual(before);
  });

  it('prices every flower at 20–80 THB in integer satang', () => {
    for (const flower of SEED_FLOWERS) {
      expect(Number.isInteger(flower.pricePerStemSatang)).toBe(true);
      expect(flower.pricePerStemSatang).toBeGreaterThanOrEqual(2_000);
      expect(flower.pricePerStemSatang).toBeLessThanOrEqual(8_000);
    }
  });

  it('has expired and near-expiry lots, and exactly one sold-out flower in the catalog', async () => {
    const catalog = (await request(ctx.app.getHttpServer()).get('/catalog').expect(200))
      .body as CatalogResponse;
    expect(catalog.flowers).toHaveLength(SEED_FLOWERS.length);
    expect(catalog.flowers.map((f) => f.slug)).toEqual(SEED_FLOWERS.map((f) => f.slug));
    expect(catalog.flowers.filter((f) => f.soldOut).map((f) => f.slug)).toEqual(['lily']);
    expect(catalog.papers).toHaveLength(SEED_OPTIONS.filter((o) => o.type === 'paper').length);
    expect(catalog.ribbons).toHaveLength(SEED_OPTIONS.filter((o) => o.type === 'ribbon').length);
    expect(catalog.deliveryZones.map((z) => z.province)).toEqual(['bangkok', 'pathum_thani']);

    const now = new Date();
    const lots = await ctx.connection.collection('stockLots').find().toArray();
    expect(
      lots.some((l) => (l.expiresAt as Date) < now && (l.quantityRemaining as number) > 0),
    ).toBe(true);
  });

  it('dates the lots from the day it runs: old (−2 / +3) and new (today / +7) per flower', async () => {
    const flowers = ctx.connection.collection('flowers');
    const lots = ctx.connection.collection('stockLots');
    const today = todayInBusinessTz();
    const day = (n: number) => startOfBusinessDay(addDays(today, n)).getTime();
    for (const seed of SEED_FLOWERS) {
      const flower = await flowers.findOne({ slug: seed.slug });
      const rows = await lots.find({ flowerId: flower!._id }).sort({ receivedAt: 1 }).toArray();
      const received = rows.map((l) => (l.receivedAt as Date).getTime());
      const expires = rows.map((l) => (l.expiresAt as Date).getTime());
      const sellable = rows.filter((l) => (l.expiresAt as Date).getTime() >= day(1));
      if (seed.soldOut) {
        expect(sellable.every((l) => l.quantityRemaining === 0)).toBe(true);
        continue;
      }
      // Received 09:00 on the day: 8 days ago (expired yesterday), 2 days ago, today.
      expect(received).toEqual([day(-8), day(-2), day(0)].map((t) => t + 9 * 3_600_000));
      expect(expires).toEqual([day(-1), day(3), day(7)]);
      expect(sellable).toHaveLength(2);
      expect(sellable.every((l) => (l.quantityRemaining as number) > 0)).toBe(true);
    }
  });

  it('a plain re-run switches off retired seed options (olive) and the new default shows', async () => {
    const options = ctx.connection.collection('options');
    // The olive ribbon an earlier seed created, still active, with the sort order green now has.
    await options.insertOne({
      type: 'ribbon',
      name: { th: 'โอลีฟ', en: 'Olive' },
      colorHex: '#8b8f3c',
      priceSatang: 2_500,
      isActive: true,
      sortOrder: SEED_OPTIONS.findIndex((o) => o.name.en === 'Green'),
    });
    const summary = await runSeed(ctx.app, env);
    expect(summary.retired).toBe(1);
    expect((await options.findOne({ 'name.en': 'Olive' }))?.isActive).toBe(false);
    const catalog = (await request(ctx.app.getHttpServer()).get('/catalog').expect(200))
      .body as CatalogResponse;
    expect(catalog.ribbons.map((r) => r.name.en)).not.toContain('Olive');
    expect(catalog.ribbons[0]?.name.en).toBe('Green');
    // Running again changes nothing.
    expect((await runSeed(ctx.app, env)).retired).toBe(0);
    await options.deleteOne({ 'name.en': 'Olive' });
  });

  it('--reset-catalog replaces old seed rows but keeps admin-created ones', async () => {
    const flowers = ctx.connection.collection('flowers');
    const options = ctx.connection.collection('options');
    const lots = ctx.connection.collection('stockLots');
    // A flower from the previous seed version, with a lot, and an admin's own flower.
    const old = await flowers.insertOne({
      slug: 'lavender',
      name: { th: 'ลาเวนเดอร์', en: 'Lavender' },
      pricePerStemSatang: 4_500,
      colorHex: '#b9a6d6',
      modelKey: 'lavender',
      isActive: true,
      deletedAt: null,
    });
    await lots.insertOne({ flowerId: old.insertedId, quantityReceived: 5, quantityRemaining: 5 });
    await flowers.insertOne({ slug: 'orchid', name: { th: 'กล้วยไม้', en: 'Orchid' } });
    await options.insertOne({ type: 'ribbon', name: { th: 'ทอง', en: 'Gold' } });
    // An admin edit of a seed row is reset to the seed value.
    await flowers.updateOne({ slug: 'peony' }, { $set: { pricePerStemSatang: 1 } });

    const summary = await runSeed(ctx.app, env, { resetCatalog: true });
    expect(summary.removed).toBeGreaterThan(0);
    expect(await flowers.findOne({ slug: 'lavender' })).toBeNull();
    expect(await lots.countDocuments({ flowerId: old.insertedId })).toBe(0);
    expect(await flowers.findOne({ slug: 'orchid' })).not.toBeNull();
    expect(await options.findOne({ 'name.en': 'Gold' })).toBeNull();
    expect(await options.countDocuments()).toBe(SEED_OPTIONS.length);
    expect((await flowers.findOne({ slug: 'peony' }))?.pricePerStemSatang).toBe(8_000);
    await flowers.deleteOne({ slug: 'orchid' });
  });

  it('creates working admin and customer logins from the environment', async () => {
    const http = request(ctx.app.getHttpServer());
    const admin = await http
      .post('/auth/login')
      .send({ email: 'admin@example.com', password: 'admin-password-1' })
      .expect(200);
    expect((admin.body as AuthResponse).user.role).toBe('admin');

    const customer = await http
      .post('/auth/login')
      .send({ email: 'demo@example.com', password: 'demo-password-1' })
      .expect(200);
    const body = customer.body as AuthResponse;
    expect(body.user.role).toBe('customer');
    const addresses = await http
      .get('/me/addresses')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    expect(addresses.body).toEqual([
      expect.objectContaining({ province: 'bangkok', isDefault: true }),
    ]);
  });

  it('refuses to run without valid seed credentials', () => {
    expect(() => readSeedEnv({ SEED_ADMIN_EMAIL: 'x@y.co' })).toThrow(/SEED_ADMIN_PASSWORD/);
  });

  it('--demo-orders: every status over 30 days, stock taken FIFO, once per database', async () => {
    await runSeed(ctx.app, env);
    const lotsBefore = await ctx.connection
      .collection('stockLots')
      .aggregate([{ $group: { _id: null, n: { $sum: '$quantityRemaining' } } }])
      .toArray();
    const demo = await seedDemoOrders(ctx.app, {
      customerEmail: env.SEED_CUSTOMER_EMAIL,
      customerPassword: env.SEED_CUSTOMER_PASSWORD,
      adminEmail: env.SEED_ADMIN_EMAIL,
    });
    expect(demo.skipped).toBe(false);
    expect(demo.created).toBeGreaterThanOrEqual(30);
    expect(demo.customers).toBe(6);
    for (const status of ['paid', 'delivered', 'cancelled', 'expired'] as const) {
      expect(demo.byStatus[status]).toBeGreaterThan(0);
    }
    const orders = ctx.connection.collection('orders');
    expect(await orders.countDocuments({ orderNo: DEMO_ORDER_NO })).toBe(demo.created);
    expect(await orders.countDocuments({ status: 'expired', 'payment.status': 'succeeded' })).toBe(
      1,
    );
    // Orders that still hold stems took them from the lots.
    const held = await orders
      .aggregate([
        { $match: { status: { $in: ['paid', 'preparing', 'out_for_delivery'] } } },
        { $unwind: '$lotAllocations' },
        { $group: { _id: null, n: { $sum: '$lotAllocations.qty' } } },
      ])
      .toArray();
    const lotsAfter = await ctx.connection
      .collection('stockLots')
      .aggregate([{ $group: { _id: null, n: { $sum: '$quantityRemaining' } } }])
      .toArray();
    expect((lotsBefore[0]?.n as number) - (lotsAfter[0]?.n as number)).toBe(held[0]?.n ?? 0);

    const again = await seedDemoOrders(ctx.app, {
      customerEmail: env.SEED_CUSTOMER_EMAIL,
      customerPassword: env.SEED_CUSTOMER_PASSWORD,
      adminEmail: env.SEED_ADMIN_EMAIL,
    });
    expect(again).toMatchObject({ skipped: true, created: 0 });
    expect(() => assertDemoOrdersAllowed('production', 'bloom-builder-dev')).toThrow();
    expect(() => assertDemoOrdersAllowed('development', 'bloom-builder-prod')).toThrow();
    // M5.1: a test database freely; any other (the dev one) only with --confirm-dev-database.
    for (const dev of ['bloom-builder', 'bloom-builder-dev']) {
      expect(() => assertDemoOrdersAllowed('development', dev)).toThrow(/--confirm-dev-database/);
      expect(() => assertDemoOrdersAllowed('development', dev, { confirmDev: true })).not.toThrow();
    }
    expect(() => assertDemoOrdersAllowed('test', 'bloom-builder-test')).not.toThrow();
    expect(isTestDatabase('bloom_builder_test')).toBe(true);
    expect(isTestDatabase('bloom-builder')).toBe(false);
    expect(isTestDatabase('contest')).toBe(false);

    // cleanup:demo (M5.1): a dry run counts, the real run removes every demo order and customer
    // and puts every held stem back — the lots end where they were before the demo orders.
    // An admin moved one demo order on to delivered meanwhile: its stems come back too.
    const moved = await orders.findOne({ orderNo: DEMO_ORDER_NO, status: 'paid' });
    await orders.updateOne({ _id: moved!._id }, { $set: { status: 'delivered' } });
    const dry = await cleanupDemoData(ctx.connection, { dryRun: true });
    expect(dry.orders).toBe(demo.created);
    expect(dry.users).toBe(6);
    expect(await orders.countDocuments({ orderNo: DEMO_ORDER_NO })).toBe(demo.created);
    const done = await cleanupDemoData(ctx.connection);
    expect(done).toMatchObject({
      orders: demo.created,
      users: 6,
      skipped: 0,
      stemsReturned: held[0]?.n ?? 0,
    });
    expect(await orders.countDocuments({ orderNo: DEMO_ORDER_NO })).toBe(0);
    const users = ctx.connection.collection('users');
    expect(await users.countDocuments({ email: DEMO_CUSTOMER_EMAIL })).toBe(0);
    // The seed's own demo customer stays.
    expect(await users.countDocuments({ email: env.SEED_CUSTOMER_EMAIL })).toBe(1);
    const lotsClean = await ctx.connection
      .collection('stockLots')
      .aggregate([{ $group: { _id: null, n: { $sum: '$quantityRemaining' } } }])
      .toArray();
    expect(lotsClean[0]?.n).toBe(lotsBefore[0]?.n);
    expect(await cleanupDemoData(ctx.connection)).toMatchObject({ orders: 0, users: 0 });
  });
});
