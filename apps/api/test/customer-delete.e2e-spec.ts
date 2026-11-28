import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type AdminOrder,
  type AdminOrderPage,
  type ApiError,
  type CatalogResponse,
  type CheckoutResponse,
  type DeleteCustomerResponse,
  deliveryDates,
  ErrorCode,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { OrderNumberService } from '../src/orders/order-number.service';
import { RATE_LIMIT_COLLECTION } from '../src/rate-limit/rate-limit.service';
import { readSeedEnv, runSeed } from '../src/seed/seed';
import { StockAllocator } from '../src/stock/stock-allocator';
import {
  bearer,
  closeTestApp,
  createAdmin,
  createTestApp,
  registerUser,
  type SignedIn,
  type TestContext,
  uniqueEmail,
} from './utils/test-app';

const OWNER_EMAIL = 'shop-owner@example.com';

/** A minimal PNG header (the api only reads the size). */
function png(): string {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(800, 16);
  buf.writeUInt32BE(800, 20);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const ADDRESS = {
  label: 'บ้าน',
  recipientName: 'สมชาย ใจดี',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok',
  postcode: '10110',
};

// M5.2: the owner deletes a customer account. Without orders nothing is left; with finished
// orders the orders stay (shown as a deleted customer, delivery address as placed). Never while
// an order is in progress, never an admin or the owner, and nobody but the owner may do it.
describe('deleting a customer account (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let admin: SignedIn;
  let catalog: CatalogResponse;
  let snapshotDir: string;
  const http = () => request(ctx.app.getHttpServer());
  const asOwner = () => bearer(owner.accessToken);
  const db = (name: string) => ctx.connection.collection(name);
  const oid = (id: string) => new Types.ObjectId(id);

  const remove = (id: string, as = owner) =>
    http().delete(`/admin/customers/${id}`).set(bearer(as.accessToken));

  function expectCode(res: request.Response, status: number, code: string): void {
    expect(res.status).toBe(status);
    expect((res.body as ApiError).code).toBe(code);
  }

  /** A customer with an address, a preset, an email link and a rate-limit counter. */
  async function customerWithData(): Promise<SignedIn & { addressId: string }> {
    const user = await registerUser(ctx, { email: uniqueEmail('gone'), phone: '0811112222' });
    const addressId = (
      (await http().post('/me/addresses').set(bearer(user.accessToken)).send(ADDRESS).expect(201))
        .body as { id: string }[]
    )[0]!.id;
    await http()
      .post('/me/presets')
      .set(bearer(user.accessToken))
      .send({
        name: 'ช่อโปรด',
        stems: [{ flowerId: catalog.flowers[0]!.id, slot: 0 }],
        paperId: catalog.papers[0]!.id,
        ribbonId: catalog.ribbons[0]!.id,
      })
      .expect(201);
    await http().post('/auth/forgot-password').send({ email: user.email }).expect(202);
    await db(RATE_LIMIT_COLLECTION).insertOne({
      _id: `email:addr:${user.email}` as unknown as Types.ObjectId,
      count: 1,
      resetAt: new Date(Date.now() + 3_600_000),
    });
    return { ...user, addressId };
  }

  /** Checkout (pending_payment); `pay` = mock payment succeeds (paid). */
  async function order(user: SignedIn & { addressId: string }, pay: boolean): Promise<string> {
    const res = (
      await http()
        .post('/checkout')
        .set(bearer(user.accessToken))
        .send({
          stems: [{ flowerId: catalog.flowers.find((f) => f.slug === 'tulip')!.id, slot: 3 }],
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
          addressId: user.addressId,
          deliveryDate: deliveryDates()[0],
          deliverySlot: '09-12',
          snapshotImage: png(),
        })
        .expect(201)
    ).body as CheckoutResponse;
    if (pay) {
      await http()
        .post(`/payments/mock/${res.mockPaymentId}/succeed`)
        .set(bearer(user.accessToken))
        .expect(200);
    }
    return res.orderId;
  }

  async function deliver(orderId: string): Promise<void> {
    const steps = ['paid', 'preparing', 'out_for_delivery', 'delivered'] as const;
    for (let i = 1; i < steps.length; i += 1) {
      await http()
        .patch(`/admin/orders/${orderId}/status`)
        .set(asOwner())
        .send({ from: steps[i - 1], status: steps[i] })
        .expect(200);
    }
  }

  async function nothingPersonalLeft(user: SignedIn): Promise<void> {
    const userId = oid(user.userId);
    expect(await db('users').countDocuments({ _id: userId })).toBe(0);
    expect(await db('users').countDocuments({ email: user.email })).toBe(0);
    for (const name of ['presets', 'refreshSessions', 'emailTokens']) {
      expect(await db(name).countDocuments({ userId })).toBe(0);
    }
    expect(
      await db(RATE_LIMIT_COLLECTION).countDocuments({
        _id: `email:addr:${user.email}` as unknown as Types.ObjectId,
      }),
    ).toBe(0);
    // Signed out everywhere, and cannot sign in.
    await http().get('/me').set(bearer(user.accessToken)).expect(401);
    await http()
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(401);
  }

  beforeAll(async () => {
    snapshotDir = mkdtempSync(join(tmpdir(), 'bb-delete-snapshots-'));
    ctx = await createTestApp({
      env: { SNAPSHOT_DIR: snapshotDir, PAYMENT_PROVIDER: 'mock', OWNER_EMAIL },
    });
    await runSeed(
      ctx.app,
      readSeedEnv({
        SEED_ADMIN_EMAIL: 'seed-admin@example.com',
        SEED_ADMIN_PASSWORD: 'admin-password-1',
        SEED_CUSTOMER_EMAIL: 'seed-demo@example.com',
        SEED_CUSTOMER_PASSWORD: 'demo-password-1',
      }),
    );
    catalog = (await http().get('/catalog').expect(200)).body as CatalogResponse;
    owner = await registerUser(ctx, { email: OWNER_EMAIL, name: 'Owner' });
    admin = await createAdmin(ctx);
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    rmSync(snapshotDir, { recursive: true, force: true });
  });

  it('an account without orders: everything goes', async () => {
    const user = await customerWithData();
    const detail = await http().get(`/admin/customers/${user.userId}`).set(asOwner()).expect(200);
    expect(detail.body).toMatchObject({ viewerIsOwner: true });

    const res = await remove(user.userId).expect(200);
    expect(res.body as DeleteCustomerResponse).toEqual({ ordersKept: 0 });
    await nothingPersonalLeft(user);
    await http().get(`/admin/customers/${user.userId}`).set(asOwner()).expect(404);
    await remove(user.userId).expect(404);
  });

  it('an account with finished orders: the orders stay, as a deleted customer', async () => {
    const user = await customerWithData();
    const delivered = await order(user, true);
    await deliver(delivered);
    const expired = await order(user, false);
    // Never paid: the reservation ran out.
    await db('orders').updateOne({ _id: oid(expired) }, { $set: { status: 'expired' } });

    const res = await remove(user.userId).expect(200);
    expect(res.body as DeleteCustomerResponse).toEqual({ ordersKept: 2 });
    await nothingPersonalLeft(user);

    const kept = (await http().get(`/admin/orders/${delivered}`).set(asOwner()).expect(200))
      .body as AdminOrder;
    expect(kept.customer).toEqual({
      id: user.userId,
      name: '',
      email: '',
      phone: null,
      deleted: true,
    });
    // The delivery address the order was placed with is kept as it was.
    expect(kept.delivery.address).toMatchObject({
      recipientName: ADDRESS.recipientName,
      recipientPhone: ADDRESS.recipientPhone,
      line1: ADDRESS.line1,
      postcode: ADDRESS.postcode,
    });

    const list = (
      await http()
        .get(`/admin/orders?customerId=${user.userId}&status=delivered`)
        .set(asOwner())
        .expect(200)
    ).body as AdminOrderPage;
    expect(list.items.map((o) => [o.id, o.customer.deleted])).toEqual([[delivered, true]]);
    // Every page that lists orders still answers.
    await http().get('/admin/orders').set(asOwner()).expect(200);
    await http().get('/admin/dashboard').set(asOwner()).expect(200);
    await http().get('/admin/presets').set(asOwner()).expect(200);
  });

  it('refused while an order is awaiting payment, in progress or owed a refund', async () => {
    const user = await customerWithData();
    const pending = await order(user, false);
    const blocked = await remove(user.userId);
    expectCode(blocked, 409, ErrorCode.ACCOUNT_HAS_OPEN_ORDERS);
    expect(blocked.body).toMatchObject({
      details: { orders: [{ status: 'pending_payment' }] },
    });

    await db('orders').updateOne({ _id: oid(pending) }, { $set: { status: 'expired' } });
    const paid = await order(user, true);
    expectCode(await remove(user.userId), 409, ErrorCode.ACCOUNT_HAS_OPEN_ORDERS);

    // Cancelled after payment: the refund is still owed.
    await http()
      .patch(`/admin/orders/${paid}/status`)
      .set(asOwner())
      .send({ from: 'paid', status: 'cancelled', reason: 'ลูกค้าขอยกเลิก' })
      .expect(200);
    expectCode(await remove(user.userId), 409, ErrorCode.ACCOUNT_HAS_OPEN_ORDERS);
    await http()
      .patch(`/admin/orders/${paid}/refund`)
      .set(asOwner())
      .send({ refundStatus: 'refunded' })
      .expect(200);

    // Nothing was touched by the refusals; now it goes.
    await http().get('/me').set(bearer(user.accessToken)).expect(200);
    await remove(user.userId).expect(200);
  });

  describe('while the customer is checking out (#8)', () => {
    function gate(): { open: () => void; opened: Promise<void> } {
      let open!: () => void;
      const opened = new Promise<void>((resolve) => (open = resolve));
      return { open, opened };
    }

    function startCheckout(user: SignedIn & { addressId: string }): Promise<request.Response> {
      return http()
        .post('/checkout')
        .set(bearer(user.accessToken))
        .send({
          stems: [{ flowerId: catalog.flowers.find((f) => f.slug === 'tulip')!.id, slot: 3 }],
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
          addressId: user.addressId,
          deliveryDate: deliveryDates()[0],
          deliverySlot: '09-12',
          snapshotImage: png(),
        })
        .then((res) => res);
    }

    /** Orders whose customer no longer exists — must never happen. */
    async function ordersWithoutCustomer(userId: string): Promise<number> {
      const exists = await db('users').countDocuments({ _id: oid(userId) });
      return exists ? 0 : db('orders').countDocuments({ userId: oid(userId) });
    }

    afterEach(() => jest.restoreAllMocks());

    it('a deletion arriving while the checkout reserves the stems waits for it, then refuses', async () => {
      const user = await customerWithData();
      const allocator = ctx.app.get(StockAllocator, { strict: false });
      const allocate = allocator.allocate.bind(allocator);
      const reserving = gate();
      const release = gate();
      jest.spyOn(allocator, 'allocate').mockImplementationOnce(async (...args) => {
        reserving.open();
        await release.opened;
        return allocate(...args);
      });

      const checkout = startCheckout(user);
      await reserving.opened;
      const deletion = remove(user.userId).then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 300));
      release.open();

      expect((await checkout).status).toBe(201);
      expectCode(await deletion, 409, ErrorCode.ACCOUNT_HAS_OPEN_ORDERS);
      expect(await db('users').countDocuments({ _id: oid(user.userId) })).toBe(1);
      expect(await ordersWithoutCustomer(user.userId)).toBe(0);
    });

    it('a deletion that lands before the reservation: the checkout creates no order and holds no stems', async () => {
      const user = await customerWithData();
      const tulip = catalog.flowers.find((f) => f.slug === 'tulip')!.id;
      const stockOf = async () =>
        (
          await db('stockLots')
            .aggregate<{ n: number }>([
              { $match: { flowerId: oid(tulip) } },
              { $group: { _id: null, n: { $sum: '$quantityRemaining' } } },
            ])
            .toArray()
        )[0]!.n;
      const before = await stockOf();
      const numbers = ctx.app.get(OrderNumberService, { strict: false });
      const next = numbers.next.bind(numbers);
      const validated = gate();
      const release = gate();
      jest.spyOn(numbers, 'next').mockImplementationOnce(async (...args) => {
        validated.open();
        await release.opened;
        return next(...args);
      });

      const checkout = startCheckout(user);
      await validated.opened;
      const deletion = await remove(user.userId);
      expect(deletion.status).toBe(200);
      release.open();

      expectCode(await checkout, 401, ErrorCode.AUTH_UNAUTHORIZED);
      expect(await db('orders').countDocuments({ userId: oid(user.userId) })).toBe(0);
      expect(await stockOf()).toBe(before);
    });

    it('racing many times, every outcome keeps orders with their customer', async () => {
      for (let i = 0; i < 6; i += 1) {
        const user = await customerWithData();
        const [checkout, deletion] = await Promise.all([
          startCheckout(user),
          new Promise((resolve) => setTimeout(resolve, i * 15)).then(() => remove(user.userId)),
        ]);
        expect(await ordersWithoutCustomer(user.userId)).toBe(0);
        if (deletion.status === 200) expect(checkout.status).not.toBe(201);
        else expectCode(deletion, 409, ErrorCode.ACCOUNT_HAS_OPEN_ORDERS);
      }
    });
  });

  it('only the owner may delete; never the owner or another admin', async () => {
    const user = await customerWithData();
    expectCode(await remove(user.userId, admin), 403, ErrorCode.OWNER_ONLY);
    const asAdmin = await http()
      .get(`/admin/customers/${user.userId}`)
      .set(bearer(admin.accessToken));
    expect(asAdmin.body).toMatchObject({ viewerIsOwner: false });
    await http().get('/me').set(bearer(user.accessToken)).expect(200);

    expectCode(await remove(admin.userId), 403, ErrorCode.ACCOUNT_IS_ADMIN);
    expectCode(await remove(owner.userId), 403, ErrorCode.OWNER_PROTECTED);
    await http()
      .delete(`/admin/customers/${user.userId}`)
      .set(bearer(user.accessToken))
      .expect(403);

    // Once the admin role is removed, the account can go.
    await http().delete(`/admin/team/members/${admin.userId}`).set(asOwner()).expect(204);
    await remove(admin.userId).expect(200);
  });
});
