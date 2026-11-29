import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addDays,
  type CatalogResponse,
  type CheckoutRequest,
  type CheckoutResponse,
  deliveryDates,
  ErrorCode,
  type Order,
  startOfBusinessDay,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { PAYMENT_PROVIDER } from '../src/payments/payment-provider';
import { readSeedEnv, runSeed } from '../src/seed/seed';
import { bangkokAddress, FakeProvider, png } from './utils/checkout-fixtures';
import {
  closeTestApp,
  createTestApp,
  registerUser,
  type SignedIn,
  type TestContext,
} from './utils/test-app';

const CRON_SECRET = 'cron-secret-for-e2e-0123456789-abcdef';
const SLOTS = [0, 1, 2, 3, 4, 5] as const;

/**
 * M7: Vercel Hobby has no per-minute cron. Overdue reservations come back lazily — before stock is
 * read and inside the checkout transaction — and through POST /internal/expire-reservations.
 */
describe('releasing expired reservations without a cron (e2e)', () => {
  let ctx: TestContext;
  let catalog: CatalogResponse;
  let alice: SignedIn;
  let bob: SignedIn;
  const addressOf = new Map<SignedIn, string>();
  let snapshotDir: string;
  const provider = new FakeProvider();
  const tomorrow = deliveryDates()[0]!;

  const http = () => request(ctx.app.getHttpServer());
  const as = (user: SignedIn) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${user.accessToken}`),
    post: (url: string) => http().post(url).set('Authorization', `Bearer ${user.accessToken}`),
  });
  const orders = () => ctx.connection.collection('orders');
  const lots = () => ctx.connection.collection('stockLots');

  /** A flower of its own with one lot of `qty` stems, so other tests cannot touch its stock. */
  async function flowerWithStock(slug: string, qty: number): Promise<string> {
    const today = todayInBusinessTz();
    const { insertedId } = await ctx.connection.collection('flowers').insertOne({
      slug,
      name: { th: slug, en: slug },
      description: { th: '', en: '' },
      pricePerStemSatang: 5000,
      colorHex: '#E7A1B0',
      modelKey: 'rose',
      thumbnailUrl: null,
      isActive: true,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await lots().insertOne({
      flowerId: insertedId,
      quantityReceived: qty,
      quantityRemaining: qty,
      receivedAt: new Date(),
      expiresAt: startOfBusinessDay(addDays(today, 7)),
      adjustments: [],
      note: `[e2e] ${slug}`,
      createdBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return insertedId.toHexString();
  }

  const remaining = async (flowerId: string) =>
    (await lots().findOne({ flowerId: new Types.ObjectId(flowerId) }))!.quantityRemaining as number;

  const sellable = async (flowerId: string) => {
    const res = await http().get('/catalog').expect(200);
    return (res.body as CatalogResponse).flowers.find((f) => f.id === flowerId)!.sellableStock;
  };

  function checkout(user: SignedIn, flowerId: string, stems: number) {
    const body: CheckoutRequest = {
      stems: Array.from({ length: stems }, (_, i) => ({ flowerId, slot: SLOTS[i]! })),
      paperId: catalog.papers[0]!.id,
      ribbonId: catalog.ribbons[0]!.id,
      addressId: addressOf.get(user)!,
      deliveryDate: tomorrow,
      deliverySlot: '09-12',
      snapshotImage: png(),
    };
    return as(user).post('/checkout').send(body);
  }

  /** Moves a reservation's deadline into the past: what 15 minutes without payment look like. */
  const letExpire = (orderId: string) =>
    orders().updateOne(
      { _id: new Types.ObjectId(orderId) },
      { $set: { reservationExpiresAt: new Date(Date.now() - 60_000) } },
    );

  const orderDoc = (orderId: string) => orders().findOne({ _id: new Types.ObjectId(orderId) });

  beforeAll(async () => {
    snapshotDir = mkdtempSync(join(tmpdir(), 'bb-snapshots-'));
    ctx = await createTestApp({
      env: { SNAPSHOT_DIR: snapshotDir, CRON_SECRET },
      configure: (b) => b.overrideProvider(PAYMENT_PROVIDER).useValue(provider),
    });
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
    for (const user of [alice, bob]) {
      const res = await as(user).post('/me/addresses').send(bangkokAddress).expect(201);
      addressOf.set(user, (res.body as { id: string }[])[0]!.id);
    }
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    rmSync(snapshotDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    provider.name = 'stripe';
    provider.cancelResult = 'canceled';
    provider.cancelled = [];
  });

  it('reading the catalog gives back the stems of an expired reservation, no cron involved', async () => {
    const flowerId = await flowerWithStock('lazy-catalog', 3);
    const created = (await checkout(alice, flowerId, 2).expect(201)).body as CheckoutResponse;
    expect(await sellable(flowerId)).toBe(1);

    // Still within its 15 minutes: nothing is released.
    expect(await sellable(flowerId)).toBe(1);
    expect((await orderDoc(created.orderId))!.status).toBe('pending_payment');

    await letExpire(created.orderId);
    expect(await sellable(flowerId)).toBe(3);
    expect(await remaining(flowerId)).toBe(3);

    const expired = (await as(alice).get(`/me/orders/${created.orderId}`).expect(200))
      .body as Order;
    expect(expired).toMatchObject({ status: 'expired', payment: { status: 'canceled' } });
    expect(expired.statusHistory.map((h) => h.status)).toEqual(['pending_payment', 'expired']);
    // The open payment was cancelled right after the release.
    expect(provider.cancelled).toEqual([`pi_test_${provider.created}`]);
    const doc = await orderDoc(created.orderId);
    expect(doc!.payment.providerCancelPending).toBeUndefined();

    // Reading again restores nothing twice.
    expect(await sellable(flowerId)).toBe(3);
    expect(await remaining(flowerId)).toBe(3);
  });

  it('a checkout takes the last stems held by an expired reservation, in the same transaction', async () => {
    const flowerId = await flowerWithStock('lazy-checkout', 2);
    const first = (await checkout(alice, flowerId, 2).expect(201)).body as CheckoutResponse;
    expect(await remaining(flowerId)).toBe(0);

    // Before the deadline the stems are Alice's.
    const refused = await checkout(bob, flowerId, 2).expect(409);
    expect((refused.body as { code: string }).code).toBe(ErrorCode.CHECKOUT_OUT_OF_STOCK);

    await letExpire(first.orderId);
    const second = (await checkout(bob, flowerId, 2).expect(201)).body as CheckoutResponse;
    expect(await remaining(flowerId)).toBe(0);
    expect((await orderDoc(first.orderId))!.status).toBe('expired');
    expect((await orderDoc(second.orderId))!.status).toBe('pending_payment');
    // Alice's stems went back to their lot and straight to Bob: one lot allocation each.
    const lotId = (await lots().findOne({ flowerId: new Types.ObjectId(flowerId) }))!._id;
    expect((await orderDoc(second.orderId))!.lotAllocations).toEqual([
      { lotId, flowerId: new Types.ObjectId(flowerId), qty: 2 },
    ]);
  });

  it('a release that cannot reach the provider leaves the payment for the cron to cancel', async () => {
    const flowerId = await flowerWithStock('lazy-provider-down', 1);
    const created = (await checkout(alice, flowerId, 1).expect(201)).body as CheckoutResponse;
    await letExpire(created.orderId);
    const cancel = jest
      .spyOn(provider, 'cancelPayment')
      .mockRejectedValueOnce(new Error('Stripe unreachable'));

    expect(await sellable(flowerId)).toBe(1);
    const doc = await orderDoc(created.orderId);
    expect(doc!.status).toBe('expired');
    expect(doc!.payment.providerCancelPending).toBe(true);
    cancel.mockRestore();

    const res = await http()
      .post('/internal/expire-reservations')
      .set('Authorization', `Bearer ${CRON_SECRET}`)
      .expect(200);
    expect(res.body).toMatchObject({ providerCancels: { canceled: 1, latePayments: 0 } });
    expect((await orderDoc(created.orderId))!.payment.providerCancelPending).toBeUndefined();
  });

  it('a payment that went through after the release is flagged for a refund', async () => {
    const flowerId = await flowerWithStock('lazy-late-payment', 1);
    const created = (await checkout(alice, flowerId, 1).expect(201)).body as CheckoutResponse;
    await letExpire(created.orderId);
    provider.cancelResult = 'succeeded';

    expect(await sellable(flowerId)).toBe(1);
    const doc = await orderDoc(created.orderId);
    expect(doc).toMatchObject({
      status: 'expired',
      payment: { status: 'succeeded', refundStatus: 'manual_required' },
    });
    expect(await remaining(flowerId)).toBe(1);
  });

  describe('POST /internal/expire-reservations (external cron)', () => {
    it('refuses a missing or wrong secret with 401 and changes nothing', async () => {
      const flowerId = await flowerWithStock('cron-refused', 1);
      const created = (await checkout(alice, flowerId, 1).expect(201)).body as CheckoutResponse;
      await letExpire(created.orderId);

      for (const auth of [undefined, 'Bearer wrong-secret', CRON_SECRET, `Basic ${CRON_SECRET}`]) {
        const req = http().post('/internal/expire-reservations');
        const res = await (auth ? req.set('Authorization', auth) : req).expect(401);
        expect((res.body as { code: string }).code).toBe(ErrorCode.AUTH_UNAUTHORIZED);
      }
      expect((await orderDoc(created.orderId))!.status).toBe('pending_payment');
      expect(await remaining(flowerId)).toBe(0);
      // Give it its time back so the next test counts only its own order.
      await orders().updateOne(
        { _id: new Types.ObjectId(created.orderId) },
        { $set: { reservationExpiresAt: new Date(Date.now() + 15 * 60_000) } },
      );
    });

    it('expires overdue reservations with the right secret', async () => {
      const flowerId = await flowerWithStock('cron-run', 2);
      const created = (await checkout(alice, flowerId, 2).expect(201)).body as CheckoutResponse;
      await letExpire(created.orderId);

      const res = await http()
        .post('/internal/expire-reservations')
        .set('Authorization', `Bearer ${CRON_SECRET}`)
        .expect(200);
      expect(res.body).toMatchObject({ expired: 1, paid: 0, skipped: 0 });
      expect((await orderDoc(created.orderId))!.status).toBe('expired');
      expect(await remaining(flowerId)).toBe(2);
      expect(provider.cancelled).toContain(`pi_test_${provider.created}`);
    });
  });
});
