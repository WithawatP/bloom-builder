import type { AuthResponse, CatalogResponse } from '@bloom-builder/shared';
import request from 'supertest';
import { readSeedEnv, runSeed, type SeedEnv } from '../src/seed/seed';
import { SEED_FLOWERS } from '../src/seed/seed-data';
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
    expect(first).toMatchObject({ flowers: 8, options: 10, deliveryZones: 2, users: 2 });
    expect(first.inserted).toBeGreaterThan(0);
    const before = await counts();
    expect(before).toMatchObject({ flowers: 8, options: 10, deliveryZones: 2, users: 2 });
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
    expect(catalog.flowers).toHaveLength(8);
    expect(catalog.flowers.filter((f) => f.soldOut).map((f) => f.slug)).toEqual(['tulip-yellow']);
    expect(catalog.papers).toHaveLength(5);
    expect(catalog.ribbons).toHaveLength(5);
    expect(catalog.deliveryZones.map((z) => z.province)).toEqual(['bangkok', 'pathum_thani']);

    const now = new Date();
    const lots = await ctx.connection.collection('stockLots').find().toArray();
    expect(
      lots.some((l) => (l.expiresAt as Date) < now && (l.quantityRemaining as number) > 0),
    ).toBe(true);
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
});
