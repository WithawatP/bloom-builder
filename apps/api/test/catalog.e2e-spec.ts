import {
  addDays,
  type CatalogResponse,
  catalogStockDate,
  type CreateFlowerRequest,
  type Flower,
  startOfBusinessDay,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import {
  bearer,
  closeTestApp,
  createAdmin,
  createTestApp,
  type SignedIn,
  type TestContext,
} from './utils/test-app';

describe('GET /catalog (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;
  const http = () => request(ctx.app.getHttpServer());

  const today = todayInBusinessTz();
  const tomorrow = catalogStockDate();

  async function flower(slug: string, extra: Partial<CreateFlowerRequest> = {}): Promise<Flower> {
    const res = await http()
      .post('/admin/flowers')
      .set(bearer(admin.accessToken))
      .send({
        slug,
        name: { th: slug, en: slug },
        pricePerStemSatang: 5_000,
        colorHex: '#cc3366',
        modelKey: slug.replace(/-/g, '_'),
        ...extra,
      })
      .expect(201);
    return res.body as Flower;
  }

  /** Inserted directly so quantityRemaining can differ from quantityReceived. */
  async function lot(flowerId: string, expires: string, remaining: number, received = 20) {
    await ctx.connection.collection('stockLots').insertOne({
      flowerId: new Types.ObjectId(flowerId),
      quantityReceived: received,
      quantityRemaining: remaining,
      receivedAt: startOfBusinessDay(addDays(today, -3)),
      expiresAt: startOfBusinessDay(expires),
      note: null,
      createdBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  let fresh: Flower;
  let onlyExpired: Flower;
  let emptied: Flower;
  let expiresToday: Flower;
  let inactive: Flower;
  let deleted: Flower;

  beforeAll(async () => {
    ctx = await createTestApp();
    admin = await createAdmin(ctx);

    fresh = await flower('rose-red');
    await lot(fresh.id, addDays(today, 5), 7);
    await lot(fresh.id, tomorrow, 3); // still fresh tomorrow
    await lot(fresh.id, addDays(today, -1), 50); // expired

    onlyExpired = await flower('tulip-yellow');
    await lot(onlyExpired.id, addDays(today, -2), 30);

    emptied = await flower('lily-white');
    await lot(emptied.id, addDays(today, 5), 0);

    expiresToday = await flower('daisy');
    await lot(expiresToday.id, today, 10); // not deliverable tomorrow

    inactive = await flower('orchid', { isActive: false });
    await lot(inactive.id, addDays(today, 5), 10);

    deleted = await flower('peony');
    await lot(deleted.id, addDays(today, 5), 10);
    await http().delete(`/admin/flowers/${deleted.id}`).set(bearer(admin.accessToken)).expect(204);

    const option = (body: object) =>
      http().post('/admin/options').set(bearer(admin.accessToken)).send(body).expect(201);
    await option({
      type: 'paper',
      name: { th: 'ครีม', en: 'Cream' },
      colorHex: '#f9f6f0',
      priceSatang: 3_000,
      sortOrder: 2,
    });
    await option({
      type: 'paper',
      name: { th: 'ชมพู', en: 'Pink' },
      colorHex: '#f6c1cc',
      priceSatang: 3_500,
      sortOrder: 1,
    });
    await option({
      type: 'paper',
      name: { th: 'ดำ', en: 'Black' },
      colorHex: '#222222',
      priceSatang: 3_000,
      isActive: false,
    });
    await option({
      type: 'ribbon',
      name: { th: 'ทอง', en: 'Gold' },
      colorHex: '#d4af37',
      priceSatang: 2_000,
    });

    const zone = (body: object) =>
      http().post('/admin/delivery-zones').set(bearer(admin.accessToken)).send(body).expect(201);
    await zone({ province: 'pathum_thani', feeSatang: 15_000 });
    await zone({ province: 'bangkok', feeSatang: 10_000 });
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  async function getCatalog(): Promise<CatalogResponse> {
    const res = await http().get('/catalog').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    return res.body as CatalogResponse;
  }

  it('is public and computes stock for tomorrow (Asia/Bangkok)', async () => {
    const catalog = await getCatalog();
    expect(catalog.stockDate).toBe(tomorrow);
  });

  it('hides inactive and soft-deleted flowers', async () => {
    const slugs = (await getCatalog()).flowers.map((f) => f.slug);
    expect(slugs).toEqual(['rose-red', 'tulip-yellow', 'lily-white', 'daisy']);
    expect(slugs).not.toContain(inactive.slug);
    expect(slugs).not.toContain(deleted.slug);
  });

  it('reports sellable stock and soldOut per flower', async () => {
    const bySlug = Object.fromEntries((await getCatalog()).flowers.map((f) => [f.slug, f]));
    expect(bySlug['rose-red']).toMatchObject({ sellableStock: 10, soldOut: false });
    expect(bySlug['tulip-yellow']).toMatchObject({ sellableStock: 0, soldOut: true });
    expect(bySlug['lily-white']).toMatchObject({ sellableStock: 0, soldOut: true });
    expect(bySlug['daisy']).toMatchObject({ sellableStock: 0, soldOut: true });
  });

  it('shows a flower again once it is reactivated', async () => {
    await http()
      .patch(`/admin/flowers/${inactive.id}`)
      .set(bearer(admin.accessToken))
      .send({ isActive: true })
      .expect(200);
    const orchid = (await getCatalog()).flowers.find((f) => f.slug === 'orchid');
    expect(orchid).toMatchObject({ sellableStock: 10, soldOut: false });
    await http()
      .patch(`/admin/flowers/${inactive.id}`)
      .set(bearer(admin.accessToken))
      .send({ isActive: false })
      .expect(200);
  });

  it('lists active options split by type in sortOrder, and active delivery fees', async () => {
    const catalog = await getCatalog();
    expect(catalog.papers.map((p) => p.name.en)).toEqual(['Pink', 'Cream']);
    expect(catalog.ribbons.map((r) => r.name.en)).toEqual(['Gold']);
    expect(catalog.deliveryZones).toEqual([
      { province: 'bangkok', feeSatang: 10_000 },
      { province: 'pathum_thani', feeSatang: 15_000 },
    ]);
  });

  it('never exposes admin-only fields', async () => {
    const [first] = (await getCatalog()).flowers;
    expect(Object.keys(first!).sort()).toEqual(
      [
        'colorHex',
        'description',
        'id',
        'modelKey',
        'name',
        'pricePerStemSatang',
        'sellableStock',
        'slug',
        'soldOut',
        'thumbnailUrl',
      ].sort(),
    );
  });
});
