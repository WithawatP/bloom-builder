import {
  ARRANGEMENT_FEE_SATANG,
  type CatalogResponse,
  type CreatePresetRequest,
  ErrorCode,
  MAX_PRESETS_PER_USER,
  type Preset,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { readSeedEnv, runSeed } from '../src/seed/seed';
import {
  closeTestApp,
  createTestApp,
  registerUser,
  type SignedIn,
  type TestContext,
} from './utils/test-app';

describe('presets (e2e)', () => {
  let ctx: TestContext;
  let catalog: CatalogResponse;
  let alice: SignedIn;
  let bob: SignedIn;

  const http = () => request(ctx.app.getHttpServer());
  const as = (user: SignedIn) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${user.accessToken}`),
    post: (url: string) => http().post(url).set('Authorization', `Bearer ${user.accessToken}`),
    patch: (url: string) => http().patch(url).set('Authorization', `Bearer ${user.accessToken}`),
    delete: (url: string) => http().delete(url).set('Authorization', `Bearer ${user.accessToken}`),
  });
  const flower = (slug: string) => catalog.flowers.find((f) => f.slug === slug)!;
  const bouquet = (overrides: Partial<CreatePresetRequest> = {}): CreatePresetRequest => ({
    name: 'ช่อของฉัน 1',
    stems: [
      { flowerId: flower('tulip').id, slot: 3 },
      { flowerId: flower('rose-pink').id, slot: 0 },
    ],
    paperId: catalog.papers[0]!.id,
    ribbonId: catalog.ribbons[0]!.id,
    ...overrides,
  });

  beforeAll(async () => {
    ctx = await createTestApp();
    await runSeed(
      ctx.app,
      readSeedEnv({
        SEED_ADMIN_EMAIL: 'admin@example.com',
        SEED_ADMIN_PASSWORD: 'admin-password-1',
        SEED_CUSTOMER_EMAIL: 'demo@example.com',
        SEED_CUSTOMER_PASSWORD: 'demo-password-1',
      }),
    );
    catalog = (await http().get('/catalog').expect(200)).body as CatalogResponse;
    alice = await registerUser(ctx, { name: 'Alice' });
    bob = await registerUser(ctx, { name: 'Bob' });
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  beforeEach(async () => {
    await ctx.connection.collection('presets').deleteMany({});
  });

  it('needs a signed-in user', async () => {
    await http().get('/me/presets').expect(401);
    await http().post('/me/presets').send(bouquet()).expect(401);
  });

  it('creates, lists, reads, renames, overwrites and deletes', async () => {
    const created = (await as(alice).post('/me/presets').send(bouquet()).expect(201))
      .body as Preset;
    expect(created).toMatchObject({ name: 'ช่อของฉัน 1', paperId: catalog.papers[0]!.id });
    expect(created.availability).toMatchObject({
      status: 'ok',
      soldOutFlowers: [],
      paper: null,
      ribbon: null,
    });
    expect(created.availability.priceSatang).toBe(
      flower('tulip').pricePerStemSatang +
        flower('rose-pink').pricePerStemSatang +
        catalog.papers[0]!.priceSatang +
        catalog.ribbons[0]!.priceSatang +
        ARRANGEMENT_FEE_SATANG,
    );

    const list = (await as(alice).get('/me/presets').expect(200)).body as Preset[];
    expect(list.map((p) => p.id)).toEqual([created.id]);
    await as(alice).get(`/me/presets/${created.id}`).expect(200);

    const renamed = (
      await as(alice).patch(`/me/presets/${created.id}`).send({ name: '  วันเกิดแม่ ' }).expect(200)
    ).body as Preset;
    expect(renamed.name).toBe('วันเกิดแม่');
    expect(renamed.stems).toEqual(created.stems);

    const stems = [{ flowerId: flower('daisy').id, slot: 5 }];
    const overwritten = (
      await as(alice)
        .patch(`/me/presets/${created.id}`)
        .send({ stems, ribbonId: catalog.ribbons[1]!.id })
        .expect(200)
    ).body as Preset;
    expect(overwritten).toMatchObject({ name: 'วันเกิดแม่', stems, ribbonId: catalog.ribbons[1]!.id });

    await as(alice).delete(`/me/presets/${created.id}`).expect(204);
    await as(alice).get(`/me/presets/${created.id}`).expect(404);
  });

  it(`refuses the ${MAX_PRESETS_PER_USER + 1}th preset with 409 PRESET_LIMIT`, async () => {
    for (let i = 1; i <= MAX_PRESETS_PER_USER; i++) {
      await as(alice)
        .post('/me/presets')
        .send(bouquet({ name: `ช่อ ${i}` }))
        .expect(201);
    }
    const res = await as(alice)
      .post('/me/presets')
      .send(bouquet({ name: 'one too many' }))
      .expect(409);
    expect(res.body).toMatchObject({ code: ErrorCode.PRESET_LIMIT });
    expect(await ctx.connection.collection('presets').countDocuments()).toBe(MAX_PRESETS_PER_USER);
    // Someone else still can.
    await as(bob).post('/me/presets').send(bouquet()).expect(201);
  });

  it("never shows or changes another customer's preset", async () => {
    const mine = (await as(alice).post('/me/presets').send(bouquet()).expect(201)).body as Preset;
    expect((await as(bob).get('/me/presets').expect(200)).body).toEqual([]);
    await as(bob).get(`/me/presets/${mine.id}`).expect(404);
    await as(bob).patch(`/me/presets/${mine.id}`).send({ name: 'mine now' }).expect(404);
    await as(bob).delete(`/me/presets/${mine.id}`).expect(404);
    expect(((await as(alice).get(`/me/presets/${mine.id}`).expect(200)).body as Preset).name).toBe(
      'ช่อของฉัน 1',
    );
  });

  it('validates the body', async () => {
    const bad = async (body: object, code: string) => {
      const res = await as(alice).post('/me/presets').send(body).expect(400);
      expect(res.body).toMatchObject({ code });
      return res.body as { details: { path: string }[] };
    };
    await bad(bouquet({ name: '   ' }), ErrorCode.VALIDATION_ERROR);
    await bad(bouquet({ name: 'x'.repeat(41) }), ErrorCode.VALIDATION_ERROR);
    await bad(bouquet({ stems: [] }), ErrorCode.VALIDATION_ERROR);
    await bad({ ...bouquet(), fillers: [] }, ErrorCode.VALIDATION_ERROR);
    const taken = await bad(
      bouquet({
        stems: [
          { flowerId: flower('tulip').id, slot: 2 },
          { flowerId: flower('daisy').id, slot: 2 },
        ],
      }),
      ErrorCode.PRESET_SLOT_TAKEN,
    );
    expect(taken.details[0]).toMatchObject({ path: 'stems.1.slot' });
    const unknown = await bad(
      bouquet({ stems: [{ flowerId: new Types.ObjectId().toHexString(), slot: 0 }] }),
      ErrorCode.PRESET_UNKNOWN_ITEM,
    );
    expect(unknown.details[0]).toMatchObject({ path: 'stems.0.flowerId' });
    // A ribbon id given as the paper.
    const swapped = await bad(
      bouquet({ paperId: catalog.ribbons[0]!.id }),
      ErrorCode.PRESET_UNKNOWN_ITEM,
    );
    expect(swapped.details[0]).toMatchObject({ path: 'paperId' });
    await as(alice).patch(`/me/presets/${new Types.ObjectId().toHexString()}`).send({}).expect(400);
    expect(await ctx.connection.collection('presets').countDocuments()).toBe(0);
  });

  it('reports sold-out flowers and discontinued options, priced from today’s catalog', async () => {
    const lily = flower('lily'); // the seed's sold-out flower
    expect(lily.soldOut).toBe(true);
    const created = (
      await as(alice)
        .post('/me/presets')
        .send(
          bouquet({
            stems: [
              { flowerId: flower('tulip').id, slot: 3 },
              { flowerId: lily.id, slot: 0 },
              { flowerId: lily.id, slot: 1 },
            ],
          }),
        )
        .expect(201)
    ).body as Preset;
    expect(created.availability.status).toBe('sold_out');
    expect(created.availability.soldOutFlowers).toEqual([
      { flowerId: lily.id, reason: 'sold_out', name: lily.name, needed: 2, available: 0 },
    ]);
    // Only the tulip would load.
    const base =
      catalog.papers[0]!.priceSatang + catalog.ribbons[0]!.priceSatang + ARRANGEMENT_FEE_SATANG;
    expect(created.availability.priceSatang).toBe(flower('tulip').pricePerStemSatang + base);

    // The ribbon is discontinued (like the retired olive): reported by name, priced at the
    // default ribbon the builder would use instead.
    const options = ctx.connection.collection('options');
    const ribbon = catalog.ribbons[0]!;
    const plain = (
      await as(alice)
        .post('/me/presets')
        .send(bouquet({ name: 'plain' }))
        .expect(201)
    ).body as Preset;
    await options.updateOne({ _id: new Types.ObjectId(ribbon.id) }, { $set: { isActive: false } });
    try {
      const after = (await as(alice).get(`/me/presets/${plain.id}`).expect(200)).body as Preset;
      expect(after.availability).toMatchObject({
        status: 'discontinued',
        soldOutFlowers: [],
        ribbon: { optionId: ribbon.id, name: ribbon.name },
        paper: null,
      });
      expect(after.availability.priceSatang).toBe(
        flower('tulip').pricePerStemSatang +
          flower('rose-pink').pricePerStemSatang +
          catalog.papers[0]!.priceSatang +
          catalog.ribbons[1]!.priceSatang +
          ARRANGEMENT_FEE_SATANG,
      );
      // Still renameable with its discontinued ribbon.
      await as(alice).patch(`/me/presets/${plain.id}`).send({ name: 'renamed' }).expect(200);
    } finally {
      await options.updateOne({ _id: new Types.ObjectId(ribbon.id) }, { $set: { isActive: true } });
    }

    // A flower taken off sale (soft-deleted) counts as sold out, still named, reason discontinued.
    const flowers = ctx.connection.collection('flowers');
    const daisy = flower('daisy');
    const withDaisy = (
      await as(alice)
        .post('/me/presets')
        .send(bouquet({ name: 'daisy', stems: [{ flowerId: daisy.id, slot: 3 }] }))
        .expect(201)
    ).body as Preset;
    await flowers.updateOne(
      { _id: new Types.ObjectId(daisy.id) },
      { $set: { deletedAt: new Date() } },
    );
    try {
      const gone = (await as(alice).get(`/me/presets/${withDaisy.id}`).expect(200)).body as Preset;
      expect(gone.availability).toMatchObject({
        status: 'sold_out',
        soldOutFlowers: [
          {
            flowerId: daisy.id,
            reason: 'discontinued',
            name: daisy.name,
            needed: 1,
            available: 0,
          },
        ],
        priceSatang: null,
      });
    } finally {
      await flowers.updateOne({ _id: new Types.ObjectId(daisy.id) }, { $set: { deletedAt: null } });
    }
  });

  it('reserves no stock', async () => {
    const tulip = flower('tulip');
    await as(alice)
      .post('/me/presets')
      .send(bouquet({ stems: [{ flowerId: tulip.id, slot: 3 }] }))
      .expect(201);
    const after = (await http().get('/catalog').expect(200)).body as CatalogResponse;
    expect(after.flowers.find((f) => f.id === tulip.id)!.sellableStock).toBe(tulip.sellableStock);
  });
});
