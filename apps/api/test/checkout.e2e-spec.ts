import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ARRANGEMENT_FEE_SATANG,
  type CatalogResponse,
  type CheckoutRequest,
  type CheckoutResponse,
  deliveryDates,
  ErrorCode,
  type Order,
  type OrderSummary,
  type StockShortage,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import Stripe from 'stripe';
import request from 'supertest';
import { OrderExpiryService } from '../src/orders/order-expiry.service';
import { PAYMENT_PROVIDER } from '../src/payments/payment-provider';
import {
  SNAPSHOT_STORAGE,
  type SnapshotStorage,
  SnapshotStorageError,
} from '../src/snapshots/snapshot-storage';
import { readSeedEnv, runSeed } from '../src/seed/seed';
import {
  closeTestApp,
  createTestApp,
  registerUser,
  type SignedIn,
  type TestContext,
} from './utils/test-app';
import { bangkokAddress, FakeProvider, png } from './utils/checkout-fixtures';

const WEBHOOK_SECRET = 'whsec_e2e_test_secret';

describe('checkout, payments and orders (e2e)', () => {
  let ctx: TestContext;
  let catalog: CatalogResponse;
  let alice: SignedIn;
  let bob: SignedIn;
  let aliceAddressId: string;
  let bobAddressId: string;
  let snapshotDir: string;
  const provider = new FakeProvider();
  const tomorrow = deliveryDates()[0]!;

  const http = () => request(ctx.app.getHttpServer());
  const as = (user: SignedIn) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${user.accessToken}`),
    post: (url: string) => http().post(url).set('Authorization', `Bearer ${user.accessToken}`),
  });
  const flower = (slug: string) => catalog.flowers.find((f) => f.slug === slug)!;
  const lots = () => ctx.connection.collection('stockLots');
  const orders = () => ctx.connection.collection('orders');

  const body = (overrides: Partial<CheckoutRequest> = {}): CheckoutRequest => ({
    stems: [
      { flowerId: flower('tulip').id, slot: 3 },
      { flowerId: flower('tulip').id, slot: 0 },
      { flowerId: flower('rose-pink').id, slot: 1 },
    ],
    paperId: catalog.papers[0]!.id,
    ribbonId: catalog.ribbons[0]!.id,
    addressId: aliceAddressId,
    deliveryDate: tomorrow,
    deliverySlot: '12-15',
    cardMessage: 'สุขสันต์วันเกิดนะ',
    snapshotImage: png(),
    ...overrides,
  });

  /** Remaining stems per lot of a flower, oldest first. */
  async function lotState(slug: string): Promise<number[]> {
    const rows = await lots()
      .find({ flowerId: new Types.ObjectId(flower(slug).id) })
      .sort({ receivedAt: 1 })
      .toArray();
    return rows.map((l) => l.quantityRemaining as number);
  }

  async function checkout(user = alice, overrides: Partial<CheckoutRequest> = {}) {
    const res = await as(user)
      .post('/checkout')
      .send(body({ addressId: user === alice ? aliceAddressId : bobAddressId, ...overrides }));
    return res;
  }

  const order = async (id: string, user = alice) =>
    (await as(user).get(`/me/orders/${id}`).expect(200)).body as Order;

  const snapshotFile = (url: string) => {
    const [, folder, file] = /\/snapshots\/(pending|orders)\/(.+)$/.exec(url)!;
    return join(snapshotDir, folder!, file!);
  };

  function signedEvent(type: string, paymentIntentId: string, id = `evt_${Date.now()}_${type}`) {
    const payload = JSON.stringify({
      id,
      object: 'event',
      type,
      data: { object: { id: paymentIntentId, object: 'payment_intent' } },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    return { payload, signature };
  }

  const sendWebhook = (payload: string, signature: string) =>
    http()
      .post('/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signature)
      .send(payload);

  beforeAll(async () => {
    snapshotDir = mkdtempSync(join(tmpdir(), 'bb-snapshots-'));
    ctx = await createTestApp({
      env: { STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, SNAPSHOT_DIR: snapshotDir },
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
    aliceAddressId = (
      (await as(alice).post('/me/addresses').send(bangkokAddress).expect(201)).body as {
        id: string;
      }[]
    )[0]!.id;
    bobAddressId = (
      (await as(bob).post('/me/addresses').send(bangkokAddress).expect(201)).body as {
        id: string;
      }[]
    )[0]!.id;
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    rmSync(snapshotDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    provider.name = 'mock';
    provider.cancelResult = 'canceled';
    provider.cancelled = [];
    provider.testMode = true;
    provider.qrFails = false;
    provider.qrCalls = [];
  });

  it('needs a signed-in user', async () => {
    await http().post('/checkout').send(body()).expect(401);
    await http().get('/me/orders').expect(401);
  });

  it('reserves FIFO, prices on the server, then a mock success makes it paid', async () => {
    const tulipBefore = await lotState('tulip');
    const res = await checkout(alice, { sourcePresetId: new Types.ObjectId().toHexString() });
    expect(res.status).toBe(201);
    const created = res.body as CheckoutResponse;
    expect(created).toMatchObject({ provider: 'mock' });
    expect(created).not.toHaveProperty('clientSecret');
    expect(created.orderNo).toMatch(
      new RegExp(`^BB-${todayInBusinessTz().replaceAll('-', '')}-\\d{4}$`),
    );
    expect(created.mockPaymentId).toMatch(/^mock_/);

    // Server price: 2 tulips + 1 pink rose + paper + ribbon + arrangement + Bangkok delivery.
    const zone = catalog.deliveryZones.find((z) => z.province === 'bangkok')!;
    const expected =
      2 * flower('tulip').pricePerStemSatang +
      flower('rose-pink').pricePerStemSatang +
      catalog.papers[0]!.priceSatang +
      catalog.ribbons[0]!.priceSatang +
      ARRANGEMENT_FEE_SATANG +
      zone.feeSatang;
    expect(created.totalSatang).toBe(expected);

    // FIFO: the expired lot is skipped, the oldest fresh lot gives both tulips.
    const tulipAfter = await lotState('tulip');
    expect(tulipAfter[0]).toBe(tulipBefore[0]); // expired lot untouched
    expect(tulipAfter[1]).toBe(tulipBefore[1]! - 2);
    expect(tulipAfter[2]).toBe(tulipBefore[2]);

    const pending = await order(created.orderId);
    expect(pending).toMatchObject({
      status: 'pending_payment',
      delivery: { date: tomorrow, slot: '12-15', cardMessage: 'สุขสันต์วันเกิดนะ' },
      payment: { provider: 'mock', status: 'pending', paidAt: null },
    });
    expect(pending.stems.map((s) => s.slot)).toEqual([3, 0, 1]);
    expect(pending.stems[0]).toMatchObject({
      name: flower('tulip').name,
      colorHex: expect.any(String),
    });
    expect(pending.delivery.address).toMatchObject({
      recipientName: 'สมชาย ใจดี',
      postcode: '10110',
    });
    expect(pending.snapshotImageUrl).toContain('/snapshots/pending/');
    expect(existsSync(snapshotFile(pending.snapshotImageUrl!))).toBe(true);
    const stored = await orders().findOne({ _id: new Types.ObjectId(created.orderId) });
    // One allocation per flower here: both tulips from one lot, the rose from its oldest lot.
    expect(stored!.lotAllocations).toHaveLength(2);
    expect(stored!.sourcePresetId).toBeInstanceOf(Types.ObjectId);

    // Pending orders are not in the history, and nobody else can read them.
    expect(
      ((await as(alice).get('/me/orders').expect(200)).body as OrderSummary[]).map((o) => o.id),
    ).not.toContain(created.orderId);
    await as(bob).get(`/me/orders/${created.orderId}`).expect(404);
    await as(bob).post(`/payments/mock/${created.mockPaymentId}/succeed`).expect(404);

    const paid = (
      await as(alice).post(`/payments/mock/${created.mockPaymentId}/succeed`).expect(200)
    ).body as Order;
    expect(paid.status).toBe('paid');
    expect(paid.payment).toMatchObject({ status: 'succeeded', paidAt: expect.any(String) });
    expect(paid.statusHistory.map((h) => h.status)).toEqual(['pending_payment', 'paid']);

    const after = await order(created.orderId);
    expect(after.snapshotImageUrl).toContain('/snapshots/orders/');
    expect(existsSync(snapshotFile(after.snapshotImageUrl!))).toBe(true);
    expect(existsSync(snapshotFile(pending.snapshotImageUrl!))).toBe(false);
    await http()
      .get(new URL(after.snapshotImageUrl!).pathname)
      .expect(200)
      .expect('Content-Type', /png/);

    // M4.4: the order stores only the key; the URL follows the host the client called the api on
    // (localhost on this computer, the LAN IP on a phone), in the list and the detail alike.
    const keyed = await ctx.connection
      .collection('orders')
      .findOne({ _id: new Types.ObjectId(created.orderId) });
    expect(keyed!.snapshotKey).toMatch(/^orders\/[a-f\d]{24}-[a-f\d]{16}\.png$/);
    expect(keyed).not.toHaveProperty('snapshotImageUrl');
    const fromPhone = (
      await as(alice).get(`/me/orders/${created.orderId}`).set('Host', '192.168.1.20:4000')
    ).body as Order;
    expect(fromPhone.snapshotImageUrl).toBe(
      `http://192.168.1.20:4000/snapshots/${keyed!.snapshotKey}`,
    );
    const phoneList = (await as(alice).get('/me/orders').set('Host', '192.168.1.20:4000'))
      .body as OrderSummary[];
    expect(phoneList[0]!.snapshotImageUrl).toBe(fromPhone.snapshotImageUrl);

    const list = (await as(alice).get('/me/orders').expect(200)).body as OrderSummary[];
    expect(list[0]).toMatchObject({
      id: created.orderId,
      status: 'paid',
      totalSatang: expected,
      stemCount: 3,
    });

    // Settling again changes nothing; a failure after success does not expire it.
    await as(alice).post(`/payments/mock/${created.mockPaymentId}/succeed`).expect(200);
    const failedLate = (
      await as(alice).post(`/payments/mock/${created.mockPaymentId}/fail`).expect(200)
    ).body as Order;
    expect(failedLate.status).toBe('paid');
    expect(await lotState('tulip')).toEqual(tulipAfter);
  });

  it('M7.1: a pending order carries its test QR; the mock test page settles it without sign-in', async () => {
    const created = (await checkout()).body as CheckoutResponse;
    const pending = await order(created.orderId);
    expect(pending.payment.qr).toEqual({
      imageUrlPng: null,
      imageUrlSvg: null,
      hostedInstructionsUrl: expect.stringMatching(
        new RegExp(`^http://[^/]+/payments/mock/${created.mockPaymentId}/scan$`),
      ),
      expiresAt: null,
      testMode: true,
    });
    const scanPath = new URL(pending.payment.qr!.hostedInstructionsUrl).pathname;

    // The test page: no sign-in (a phone camera opens it), the order and both outcomes.
    const page = await http().get(scanPath).expect(200);
    expect(page.headers['content-type']).toMatch(/text\/html/);
    expect(page.text).toContain(created.orderNo);
    expect(page.text).toContain('value="succeed"');
    await http().post(scanPath).type('form').send({ outcome: 'maybe' }).expect(404);
    await http()
      .get(`/payments/mock/mock_${'f'.repeat(24)}/scan`)
      .expect(404);

    const done = await http().post(scanPath).type('form').send({ outcome: 'succeed' }).expect(200);
    expect(done.text).toContain('จำลองจ่ายสำเร็จแล้ว');
    const paid = await order(created.orderId);
    expect(paid.status).toBe('paid');
    expect(paid.payment.qr).toBeNull();
    // Scanning again changes nothing.
    await http().post(scanPath).type('form').send({ outcome: 'fail' }).expect(200);
    expect((await order(created.orderId)).status).toBe('paid');
  });

  it('M7.1: the mock test page can fail the payment, and is 404 while the provider is Stripe', async () => {
    const created = (await checkout()).body as CheckoutResponse;
    const scanPath = `/payments/mock/${created.mockPaymentId}/scan`;
    await http().post(scanPath).type('form').send({ outcome: 'fail' }).expect(200);
    const failed = await order(created.orderId);
    expect(failed).toMatchObject({ status: 'expired', payment: { status: 'failed', qr: null } });

    provider.name = 'stripe';
    await http().get(scanPath).expect(404);
  });

  it('M7.1: a Stripe order shows the QR from checkout and polling does not call Stripe', async () => {
    provider.name = 'stripe';
    provider.testMode = false;
    const created = (await checkout()).body as CheckoutResponse;
    const pi = (await orders().findOne({ _id: new Types.ObjectId(created.orderId) }))!.payment
      .paymentIntentId as string;
    for (let i = 0; i < 2; i++) {
      expect((await order(created.orderId)).payment.qr).toEqual({
        imageUrlPng: `https://qr.stripe.com/${pi}.png`,
        imageUrlSvg: `https://qr.stripe.com/${pi}.svg`,
        hostedInstructionsUrl: `https://payments.stripe.com/promptpay/instructions/${pi}`,
        expiresAt: null,
        testMode: false,
      });
    }
    expect(provider.qrCalls).toEqual([]);
    const done = signedEvent('payment_intent.canceled', pi);
    await sendWebhook(done.payload, done.signature).expect(200);
  });

  it('M7.1: an order without a QR asks Stripe once and keeps it; Stripe down → null, asked again', async () => {
    provider.name = 'stripe';
    provider.noQrAtCreate = true;
    const created = (await checkout()).body as CheckoutResponse;
    const pi = (await orders().findOne({ _id: new Types.ObjectId(created.orderId) }))!.payment
      .paymentIntentId as string;

    provider.qrFails = true;
    expect((await order(created.orderId)).payment.qr).toBeNull();
    provider.qrFails = false;
    expect((await order(created.orderId)).payment.qr).toMatchObject({
      hostedInstructionsUrl: `https://payments.stripe.com/promptpay/instructions/${pi}`,
      testMode: true,
    });
    await order(created.orderId);
    expect(provider.qrCalls).toEqual([pi, pi]); // the failed call, then the one kept
    const stored = await orders().findOne({ _id: new Types.ObjectId(created.orderId) });
    expect(stored!.payment.qr).toMatchObject({ imageUrlPng: `https://qr.stripe.com/${pi}.png` });
    const done = signedEvent('payment_intent.canceled', pi);
    await sendWebhook(done.payload, done.signature).expect(200);
  });

  it('M7.1: no QR once the reservation time is over', async () => {
    const created = (await checkout()).body as CheckoutResponse;
    await orders().updateOne(
      { _id: new Types.ObjectId(created.orderId) },
      { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } },
    );
    const o = await order(created.orderId);
    expect(o.payment.qr).toBeNull();
    // Settle it now so the expiry tests below only see their own orders.
    await as(alice).post(`/payments/mock/${created.mockPaymentId}/fail`).expect(200);
  });

  it('GET /me/orders sorts by date or total (?sort=, newest by default) and rejects other values', async () => {
    const pay = async (stems: CheckoutRequest['stems']) => {
      const created = (await checkout(bob, { stems }).then((r) => r.body)) as CheckoutResponse;
      await as(bob).post(`/payments/mock/${created.mockPaymentId}/succeed`).expect(200);
      return created;
    };
    // Oldest → newest: three stems, one stem, two stems.
    const three = await pay([
      { flowerId: flower('tulip').id, slot: 3 },
      { flowerId: flower('tulip').id, slot: 0 },
      { flowerId: flower('rose-pink').id, slot: 1 },
    ]);
    const one = await pay([{ flowerId: flower('tulip').id, slot: 3 }]);
    const two = await pay([
      { flowerId: flower('tulip').id, slot: 3 },
      { flowerId: flower('tulip').id, slot: 0 },
    ]);
    const ids = async (query: string) =>
      ((await as(bob).get(`/me/orders${query}`).expect(200)).body as OrderSummary[]).map(
        (o) => o.id,
      );
    const mine = (list: string[]) =>
      list.filter((id) => [three.orderId, one.orderId, two.orderId].includes(id));

    expect(mine(await ids(''))).toEqual([two.orderId, one.orderId, three.orderId]);
    expect(mine(await ids('?sort=newest'))).toEqual([two.orderId, one.orderId, three.orderId]);
    expect(mine(await ids('?sort=oldest'))).toEqual([three.orderId, one.orderId, two.orderId]);
    expect(mine(await ids('?sort=price_desc'))).toEqual([three.orderId, two.orderId, one.orderId]);
    expect(mine(await ids('?sort=price_asc'))).toEqual([one.orderId, two.orderId, three.orderId]);
    const totals = (
      (await as(bob).get('/me/orders?sort=price_desc').expect(200)).body as OrderSummary[]
    ).map((o) => o.totalSatang);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));

    const bad = await as(bob).get('/me/orders?sort=cheapest').expect(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('a mock failure expires the order and returns the stems to their lots', async () => {
    const before = { tulip: await lotState('tulip'), rose: await lotState('rose-pink') };
    const created = (await checkout()).body as CheckoutResponse;
    expect(await lotState('tulip')).not.toEqual(before.tulip);

    const failed = (
      await as(alice).post(`/payments/mock/${created.mockPaymentId}/fail`).expect(200)
    ).body as Order;
    expect(failed).toMatchObject({
      status: 'expired',
      snapshotImageUrl: null,
      payment: { status: 'failed' },
    });
    expect(failed.statusHistory.map((h) => h.status)).toEqual(['pending_payment', 'expired']);
    expect(await lotState('tulip')).toEqual(before.tulip);
    expect(await lotState('rose-pink')).toEqual(before.rose);

    const list = (await as(alice).get('/me/orders').expect(200)).body as OrderSummary[];
    expect(list.map((o) => o.id)).not.toContain(created.orderId);
    // Still readable by its owner, so the web can show "expired".
    expect((await order(created.orderId)).status).toBe('expired');
  });

  it('an unpaid reservation expires after its TTL (cron), cancelling the payment', async () => {
    const before = await lotState('tulip');
    const created = (await checkout()).body as CheckoutResponse;
    const expiry = ctx.app.get(OrderExpiryService);

    // Not yet.
    expect(await expiry.expireOverdue(new Date())).toEqual({ expired: 0, paid: 0, skipped: 0 });

    const later = new Date(new Date(created.reservationExpiresAt).getTime() + 60_000);
    const summary = await expiry.expireOverdue(later);
    expect(summary.expired).toBeGreaterThanOrEqual(1);
    expect(provider.cancelled).toContain(created.mockPaymentId);
    const expired = await order(created.orderId);
    expect(expired.status).toBe('expired');
    expect(expired.payment.status).toBe('canceled');
    expect(await lotState('tulip')).toEqual(before);

    // Running again (or on another instance) is a no-op.
    expect(await expiry.expireOverdue(later)).toEqual({ expired: 0, paid: 0, skipped: 0 });
    expect(await lotState('tulip')).toEqual(before);
  });

  it('expiry keeps an order that was paid at the last moment', async () => {
    const created = (await checkout()).body as CheckoutResponse;
    provider.cancelResult = 'succeeded';
    const later = new Date(new Date(created.reservationExpiresAt).getTime() + 60_000);
    await ctx.app.get(OrderExpiryService).expireOverdue(later);
    expect((await order(created.orderId)).status).toBe('paid');
  });

  it('Stripe webhooks: verified signature, processed once', async () => {
    provider.name = 'stripe';
    const created = (await checkout()).body as CheckoutResponse;
    expect(created).toMatchObject({ provider: 'stripe', mockPaymentId: null });
    const pi = (await orders().findOne({ _id: new Types.ObjectId(created.orderId) }))!.payment
      .paymentIntentId as string;

    const { payload, signature } = signedEvent('payment_intent.succeeded', pi, 'evt_dup_1');
    const first = await sendWebhook(payload, signature).expect(200);
    expect(first.body).toEqual({ received: true, result: 'paid' });
    const second = await sendWebhook(payload, signature).expect(200);
    expect(second.body).toEqual({ received: true, result: 'duplicate' });

    const paid = await order(created.orderId);
    expect(paid.status).toBe('paid');
    expect(paid.statusHistory.filter((h) => h.status === 'paid')).toHaveLength(1);
    expect(
      await ctx.connection
        .collection('processedEvents')
        .countDocuments({ _id: 'evt_dup_1' as never }),
    ).toBe(1);

    // Mock endpoints do not work while the provider is Stripe.
    await as(alice)
      .post(`/payments/mock/mock_${'0'.repeat(24)}/succeed`)
      .expect(404);
  });

  it('Stripe payment_failed / canceled expire the order and restore stock once', async () => {
    provider.name = 'stripe';
    const before = await lotState('tulip');
    const created = (await checkout()).body as CheckoutResponse;
    const pi = (await orders().findOne({ _id: new Types.ObjectId(created.orderId) }))!.payment
      .paymentIntentId as string;

    const failed = signedEvent('payment_intent.payment_failed', pi, 'evt_fail_1');
    expect((await sendWebhook(failed.payload, failed.signature).expect(200)).body.result).toBe(
      'expired',
    );
    const canceled = signedEvent('payment_intent.canceled', pi, 'evt_cancel_1');
    expect((await sendWebhook(canceled.payload, canceled.signature).expect(200)).body.result).toBe(
      'noop',
    );

    expect((await order(created.orderId)).status).toBe('expired');
    expect(await lotState('tulip')).toEqual(before);
  });

  it('rejects a webhook with a wrong or missing signature (400)', async () => {
    const { payload } = signedEvent('payment_intent.succeeded', 'pi_x');
    const forged = Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_wrong' });
    const res = await sendWebhook(payload, forged).expect(400);
    expect(res.body.code).toBe(ErrorCode.WEBHOOK_SIGNATURE_INVALID);
    await http().post('/webhooks/stripe').send(payload).expect(400);
    // A tampered body with the original signature fails too.
    const good = signedEvent('payment_intent.succeeded', 'pi_x');
    await sendWebhook(good.payload.replace('pi_x', 'pi_y'), good.signature).expect(400);
  });

  it('ignores a price sent by the client', async () => {
    const res = await as(alice)
      .post('/checkout')
      .send({ ...body(), totalSatang: 1, pricing: { totalSatang: 1 }, unitPriceSatang: 0 })
      .expect(201);
    const created = res.body as CheckoutResponse;
    expect(created.totalSatang).toBeGreaterThan(1);
    expect((await order(created.orderId)).pricing.totalSatang).toBe(created.totalSatang);
  });

  it('409 CHECKOUT_OUT_OF_STOCK names the short flowers and reserves nothing', async () => {
    const lily = flower('lily');
    await lots().updateMany(
      { flowerId: new Types.ObjectId(lily.id) },
      { $set: { quantityRemaining: 0 } },
    );
    const fresh = await lots().findOne(
      { flowerId: new Types.ObjectId(lily.id) },
      { sort: { receivedAt: -1 } },
    );
    await lots().updateOne({ _id: fresh!._id }, { $set: { quantityRemaining: 1 } });
    const tulipBefore = await lotState('tulip');

    const res = await checkout(alice, {
      stems: [
        { flowerId: lily.id, slot: 3 },
        { flowerId: lily.id, slot: 0 },
        { flowerId: flower('tulip').id, slot: 1 },
      ],
    }).then((r) => r);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe(ErrorCode.CHECKOUT_OUT_OF_STOCK);
    expect(res.body.details as StockShortage[]).toEqual([
      { flowerId: lily.id, name: lily.name, needed: 2, available: 1 },
    ]);
    expect(await lotState('tulip')).toEqual(tulipBefore);
    expect(await lotState('lily')).toContain(1);
  });

  it('sells the last stem once when two customers check out at the same time', async () => {
    const lily = flower('lily');
    await lots().updateMany(
      { flowerId: new Types.ObjectId(lily.id) },
      { $set: { quantityRemaining: 0 } },
    );
    const fresh = await lots().findOne(
      { flowerId: new Types.ObjectId(lily.id) },
      { sort: { receivedAt: -1 } },
    );
    await lots().updateOne({ _id: fresh!._id }, { $set: { quantityRemaining: 1 } });
    const one = { stems: [{ flowerId: lily.id, slot: 3 as const }] };

    const [a, b] = await Promise.all([checkout(alice, one), checkout(bob, one)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await lotState('lily')).toEqual(expect.not.arrayContaining([1]));
  });

  it('validates address, date, items and snapshot', async () => {
    const expectCode = async (
      overrides: Partial<CheckoutRequest>,
      code: ErrorCode,
      user = alice,
    ) => {
      const res = await checkout(user, overrides);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe(code);
    };
    await expectCode({ addressId: bobAddressId }, ErrorCode.CHECKOUT_ADDRESS_INVALID);
    await expectCode(
      { deliveryDate: todayInBusinessTz() },
      ErrorCode.CHECKOUT_DELIVERY_DATE_INVALID,
    );
    await expectCode({ deliveryDate: '2099-01-01' }, ErrorCode.CHECKOUT_DELIVERY_DATE_INVALID);
    await expectCode({ snapshotImage: png(1024, 1024) }, ErrorCode.SNAPSHOT_INVALID);
    await expectCode(
      { snapshotImage: 'data:image/png;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
      ErrorCode.SNAPSHOT_INVALID,
    );
    await expectCode({ ribbonId: catalog.papers[0]!.id }, ErrorCode.CHECKOUT_UNKNOWN_ITEM);
    await expectCode(
      { stems: [{ flowerId: new Types.ObjectId().toHexString(), slot: 3 }] },
      ErrorCode.CHECKOUT_UNKNOWN_ITEM,
    );
    const zone = await ctx.connection.collection('deliveryZones').findOne({ province: 'bangkok' });
    await ctx.connection
      .collection('deliveryZones')
      .updateOne({ _id: zone!._id }, { $set: { isActive: false } });
    try {
      const closed = await checkout(alice, {});
      expect(closed.status).toBe(409);
      expect(closed.body).toMatchObject({
        code: ErrorCode.DELIVERY_ZONE_CLOSED,
        details: { province: 'bangkok' },
      });
    } finally {
      await ctx.connection
        .collection('deliveryZones')
        .updateOne({ _id: zone!._id }, { $set: { isActive: true } });
    }
    const tooLong = await checkout(alice, { cardMessage: 'ก'.repeat(151) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('a snapshot storage that must be fixed (private Blob store) gives 503 with its own code', async () => {
    const before = await lotState('tulip');
    const storage = ctx.app.get<SnapshotStorage>(SNAPSHOT_STORAGE);
    const spy = jest
      .spyOn(storage, 'savePending')
      .mockRejectedValueOnce(new SnapshotStorageError('private store', 'make it public'));
    const res = await checkout();
    spy.mockRestore();
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ code: ErrorCode.SNAPSHOT_STORAGE_UNAVAILABLE });
    expect(await lotState('tulip')).toEqual(before);
  });

  it('a payment provider failure gives 502 and returns the stems', async () => {
    const before = await lotState('tulip');
    provider.failNext = true;
    const res = await checkout();
    expect(res.status).toBe(502);
    expect(res.body.code).toBe(ErrorCode.PAYMENT_PROVIDER_ERROR);
    expect(await lotState('tulip')).toEqual(before);
  });

  it('numbers orders per day without gaps between successful checkouts', async () => {
    const a = (await checkout()).body as CheckoutResponse;
    const b = (await checkout()).body as CheckoutResponse;
    const seq = (no: string) => Number(no.slice(-4));
    expect(seq(b.orderNo)).toBe(seq(a.orderNo) + 1);
  });
});
