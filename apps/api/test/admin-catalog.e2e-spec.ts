import type { ApiError, DeliveryZone, Flower, Option, StockLot } from '@bloom-builder/shared';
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

describe('admin catalog CRUD (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;
  const http = () => request(ctx.app.getHttpServer());
  const auth = () => bearer(admin.accessToken);

  const rose = {
    slug: 'rose-red',
    name: { th: 'กุหลาบแดง', en: 'Red rose' },
    pricePerStemSatang: 6_000,
    colorHex: '#C8102E',
    modelKey: 'rose_red',
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    admin = await createAdmin(ctx);
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  describe('flowers', () => {
    it('creates, reads, updates and soft-deletes', async () => {
      const created = (await http().post('/admin/flowers').set(auth()).send(rose).expect(201))
        .body as Flower;
      expect(created).toMatchObject({
        slug: 'rose-red',
        colorHex: '#c8102e',
        isActive: true,
        deletedAt: null,
        description: { th: '', en: '' },
        thumbnailUrl: null,
      });

      const updated = (
        await http()
          .patch(`/admin/flowers/${created.id}`)
          .set(auth())
          .send({ pricePerStemSatang: 6_500 })
          .expect(200)
      ).body as Flower;
      expect(updated.pricePerStemSatang).toBe(6_500);

      await http().delete(`/admin/flowers/${created.id}`).set(auth()).expect(204);

      // Hidden from the default list, still readable and listable with includeDeleted.
      const list = (await http().get('/admin/flowers').set(auth()).expect(200)).body as Flower[];
      expect(list.map((f) => f.id)).not.toContain(created.id);
      const all = (await http().get('/admin/flowers?includeDeleted=true').set(auth()).expect(200))
        .body as Flower[];
      expect(all.find((f) => f.id === created.id)?.deletedAt).not.toBeNull();
      await http().get(`/admin/flowers/${created.id}`).set(auth()).expect(200);

      // Deleted flowers are read-only and the document still exists.
      await http()
        .patch(`/admin/flowers/${created.id}`)
        .set(auth())
        .send({ isActive: false })
        .expect(404);
      await http().delete(`/admin/flowers/${created.id}`).set(auth()).expect(404);
      expect(await ctx.connection.collection('flowers').countDocuments({ slug: 'rose-red' })).toBe(
        1,
      );
    });

    it('keeps slugs unique, including against soft-deleted flowers', async () => {
      const res = await http().post('/admin/flowers').set(auth()).send(rose).expect(409);
      expect((res.body as ApiError).code).toBe('FLOWER_SLUG_TAKEN');
    });

    it('rejects float prices with VALIDATION_ERROR', async () => {
      const res = await http()
        .post('/admin/flowers')
        .set(auth())
        .send({ ...rose, slug: 'rose-pink', pricePerStemSatang: 59.5 })
        .expect(400);
      expect((res.body as ApiError).code).toBe('VALIDATION_ERROR');
    });
  });

  describe('stock lots', () => {
    let flowerId: string;
    const lotsUrl = () => `/admin/flowers/${flowerId}/lots`;

    beforeAll(async () => {
      flowerId = (
        (
          await http()
            .post('/admin/flowers')
            .set(auth())
            .send({ ...rose, slug: 'tulip', modelKey: 'tulip' })
            .expect(201)
        ).body as Flower
      ).id;
    });

    it('creates lots with quantityRemaining = quantityReceived and lists them FIFO', async () => {
      const newer = (
        await http()
          .post(lotsUrl())
          .set(auth())
          .send({
            quantityReceived: 30,
            receivedAt: '2026-11-12T09:00:00+07:00',
            expiresAt: '2026-11-20',
          })
          .expect(201)
      ).body as StockLot;
      expect(newer).toMatchObject({
        flowerId,
        quantityReceived: 30,
        quantityRemaining: 30,
        expiresAt: '2026-11-20',
        createdBy: admin.userId,
      });

      await http()
        .post(lotsUrl())
        .set(auth())
        .send({
          quantityReceived: 10,
          receivedAt: '2026-11-10T09:00:00+07:00',
          expiresAt: '2026-11-15',
        })
        .expect(201);

      const list = (await http().get(lotsUrl()).set(auth()).expect(200)).body as StockLot[];
      expect(list.map((l) => l.quantityReceived)).toEqual([10, 30]);
    });

    it('rejects an expiry before the receiving day', async () => {
      await http()
        .post(lotsUrl())
        .set(auth())
        .send({
          quantityReceived: 5,
          receivedAt: '2026-11-12T09:00:00+07:00',
          expiresAt: '2026-11-11',
        })
        .expect(400);
    });

    it('shifts quantityRemaining with quantityReceived and refuses to go below what was used', async () => {
      const lot = (
        await http()
          .post(lotsUrl())
          .set(auth())
          .send({ quantityReceived: 20, expiresAt: '2099-01-01' })
          .expect(201)
      ).body as StockLot;
      // Simulate 8 stems already sold from this lot.
      await ctx.connection
        .collection('stockLots')
        .updateOne({ _id: new Types.ObjectId(lot.id) }, { $set: { quantityRemaining: 12 } });

      const grown = (
        await http()
          .patch(`${lotsUrl()}/${lot.id}`)
          .set(auth())
          .send({ quantityReceived: 25, note: 'recount' })
          .expect(200)
      ).body as StockLot;
      expect(grown).toMatchObject({ quantityReceived: 25, quantityRemaining: 17, note: 'recount' });

      const shrunk = (
        await http()
          .patch(`${lotsUrl()}/${lot.id}`)
          .set(auth())
          .send({ quantityReceived: 8 })
          .expect(200)
      ).body as StockLot;
      expect(shrunk).toMatchObject({ quantityReceived: 8, quantityRemaining: 0 });

      const tooLow = await http()
        .patch(`${lotsUrl()}/${lot.id}`)
        .set(auth())
        .send({ quantityReceived: 7 })
        .expect(409);
      expect((tooLow.body as ApiError).code).toBe('LOT_QUANTITY_BELOW_USED');

      // A lot something was taken from cannot be deleted.
      const inUse = await http().delete(`${lotsUrl()}/${lot.id}`).set(auth()).expect(409);
      expect((inUse.body as ApiError).code).toBe('LOT_IN_USE');
    });

    it('deletes untouched lots', async () => {
      const lot = (
        await http()
          .post(lotsUrl())
          .set(auth())
          .send({ quantityReceived: 5, expiresAt: '2099-01-01' })
          .expect(201)
      ).body as StockLot;
      await http().delete(`${lotsUrl()}/${lot.id}`).set(auth()).expect(204);
      await http().get(`${lotsUrl()}/${lot.id}`).set(auth()).expect(404);
    });

    it('404s for unknown flowers and for lots of another flower', async () => {
      await http()
        .get(`/admin/flowers/${new Types.ObjectId().toHexString()}/lots`)
        .set(auth())
        .expect(404);
      const [someLot] = (await http().get(lotsUrl()).set(auth()).expect(200)).body as StockLot[];
      const otherFlower = (
        (
          await http()
            .post('/admin/flowers')
            .set(auth())
            .send({ ...rose, slug: 'lily', modelKey: 'lily' })
            .expect(201)
        ).body as Flower
      ).id;
      await http().get(`/admin/flowers/${otherFlower}/lots/${someLot!.id}`).set(auth()).expect(404);
    });
  });

  describe('options', () => {
    it('CRUDs papers and ribbons and filters by type', async () => {
      const paper = (
        await http()
          .post('/admin/options')
          .set(auth())
          .send({
            type: 'paper',
            name: { th: 'ครีม', en: 'Cream' },
            colorHex: '#F9F6F0',
            priceSatang: 3_000,
          })
          .expect(201)
      ).body as Option;
      expect(paper).toMatchObject({ colorHex: '#f9f6f0', isActive: true, sortOrder: 0 });
      await http()
        .post('/admin/options')
        .set(auth())
        .send({
          type: 'ribbon',
          name: { th: 'ทอง', en: 'Gold' },
          colorHex: '#d4af37',
          priceSatang: 2_000,
        })
        .expect(201);

      const papers = (await http().get('/admin/options?type=paper').set(auth()).expect(200))
        .body as Option[];
      expect(papers.map((o) => o.type)).toEqual(['paper']);
      await http().get('/admin/options?type=vase').set(auth()).expect(400);

      const off = (
        await http()
          .patch(`/admin/options/${paper.id}`)
          .set(auth())
          .send({ isActive: false })
          .expect(200)
      ).body as Option;
      expect(off.isActive).toBe(false);

      await http().delete(`/admin/options/${paper.id}`).set(auth()).expect(204);
      await http().get(`/admin/options/${paper.id}`).set(auth()).expect(404);
    });
  });

  describe('delivery zones', () => {
    it('allows one zone per served province', async () => {
      const zone = (
        await http()
          .post('/admin/delivery-zones')
          .set(auth())
          .send({ province: 'bangkok', feeSatang: 10_000 })
          .expect(201)
      ).body as DeliveryZone;

      const dup = await http()
        .post('/admin/delivery-zones')
        .set(auth())
        .send({ province: 'bangkok', feeSatang: 1 })
        .expect(409);
      expect((dup.body as ApiError).code).toBe('DELIVERY_ZONE_EXISTS');

      await http()
        .post('/admin/delivery-zones')
        .set(auth())
        .send({ province: 'chiang_mai', feeSatang: 1 })
        .expect(400);

      const updated = (
        await http()
          .patch(`/admin/delivery-zones/${zone.id}`)
          .set(auth())
          .send({ feeSatang: 12_000 })
          .expect(200)
      ).body as DeliveryZone;
      expect(updated.feeSatang).toBe(12_000);

      // The province of a zone is fixed.
      await http()
        .patch(`/admin/delivery-zones/${zone.id}`)
        .set(auth())
        .send({ province: 'pathum_thani' })
        .expect(400);
    });
  });
});
