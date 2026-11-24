import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type AdminCustomer,
  type AdminCustomerPage,
  type AdminFlowerRow,
  type AdminOrder,
  type AdminOrderPage,
  type AdminPreset,
  type AdminPresetPage,
  type ApiError,
  type CatalogResponse,
  type CheckoutResponse,
  type Dashboard,
  deliveryDates,
  ErrorCode,
  type Option,
  type Order,
  type StockLot,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { readSeedEnv, runSeed } from '../src/seed/seed';
import {
  bearer,
  closeTestApp,
  createAdmin,
  createTestApp,
  refreshCookieOf,
  registerUnverified,
  registerUser,
  type SignedIn,
  type TestContext,
} from './utils/test-app';

const ID = new Types.ObjectId().toHexString();

/** One route of every admin group (docs/SPEC.md §9 # admin). */
const ADMIN_ROUTES: [method: 'get' | 'post' | 'patch' | 'delete', path: string][] = [
  ['get', '/admin/dashboard'],
  ['get', '/admin/orders'],
  ['get', `/admin/orders/${ID}`],
  ['patch', `/admin/orders/${ID}/status`],
  ['patch', `/admin/orders/${ID}/revert`],
  ['patch', `/admin/orders/${ID}/refund`],
  ['get', '/admin/flowers'],
  ['post', '/admin/flowers'],
  ['patch', `/admin/flowers/${ID}`],
  ['delete', `/admin/flowers/${ID}`],
  ['get', `/admin/flowers/${ID}/lots`],
  ['post', `/admin/flowers/${ID}/lots`],
  ['post', `/admin/flowers/${ID}/lots/${ID}/adjustments`],
  ['delete', `/admin/flowers/${ID}/lots/${ID}`],
  ['get', '/admin/options'],
  ['post', '/admin/options'],
  ['post', '/admin/options/reorder'],
  ['patch', `/admin/options/${ID}`],
  ['get', '/admin/customers'],
  ['get', `/admin/customers/${ID}`],
  ['patch', `/admin/customers/${ID}`],
  ['delete', `/admin/customers/${ID}`],
  ['get', '/admin/presets'],
  ['patch', `/admin/presets/${ID}`],
  ['delete', `/admin/presets/${ID}`],
  ['get', '/admin/delivery-zones'],
  ['patch', `/admin/delivery-zones/${ID}`],
];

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

const address = (province: 'bangkok' | 'pathum_thani') =>
  province === 'bangkok'
    ? {
        label: 'บ้าน',
        recipientName: 'สมชาย ใจดี',
        recipientPhone: '0812345678',
        line1: '99/1 ซอยสุขุมวิท 21',
        subdistrict: 'แขวงคลองเตยเหนือ',
        district: 'เขตวัฒนา',
        province,
        postcode: '10110',
      }
    : {
        label: 'คอนโด',
        recipientName: 'สมหญิง ใจดี',
        recipientPhone: '0898765432',
        line1: '88 ถนนพหลโยธิน',
        subdistrict: 'ตำบลคลองหนึ่ง',
        district: 'อำเภอคลองหลวง',
        province,
        postcode: '12120',
      };

describe('back office (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;
  let customer: SignedIn;
  let catalog: CatalogResponse;
  let addressId: string;
  let snapshotDir: string;
  const http = () => request(ctx.app.getHttpServer());
  const asAdmin = () => bearer(admin.accessToken);
  const asCustomer = () => bearer(customer.accessToken);
  const flower = (slug: string) => catalog.flowers.find((f) => f.slug === slug)!;
  const lots = () => ctx.connection.collection('stockLots');

  async function remaining(lotIds: string[]): Promise<number[]> {
    const rows = await lots()
      .find({ _id: { $in: lotIds.map((id) => new Types.ObjectId(id)) } })
      .toArray();
    return lotIds.map((id) => rows.find((r) => r._id.toHexString() === id)!.quantityRemaining);
  }

  /** A paid order of `customer` (mock payment): two tulips + a pink rose. */
  async function paidOrder(user = customer, userAddressId = addressId): Promise<string> {
    const res = (
      await http()
        .post('/checkout')
        .set(bearer(user.accessToken))
        .send({
          stems: [
            { flowerId: flower('tulip').id, slot: 3 },
            { flowerId: flower('tulip').id, slot: 0 },
            { flowerId: flower('rose-pink').id, slot: 1 },
          ],
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
          addressId: userAddressId,
          deliveryDate: deliveryDates()[0],
          deliverySlot: '09-12',
          snapshotImage: png(),
        })
        .expect(201)
    ).body as CheckoutResponse;
    await http()
      .post(`/payments/mock/${res.mockPaymentId}/succeed`)
      .set(bearer(user.accessToken))
      .expect(200);
    return res.orderId;
  }

  const getOrder = async (id: string) =>
    (await http().get(`/admin/orders/${id}`).set(asAdmin()).expect(200)).body as AdminOrder;

  const move = (id: string, body: object) =>
    http().patch(`/admin/orders/${id}/status`).set(asAdmin()).send(body);

  beforeAll(async () => {
    snapshotDir = mkdtempSync(join(tmpdir(), 'bb-admin-snapshots-'));
    ctx = await createTestApp({ env: { SNAPSHOT_DIR: snapshotDir, PAYMENT_PROVIDER: 'mock' } });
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
    admin = await createAdmin(ctx);
    await ctx.connection
      .collection('users')
      .updateOne({ _id: new Types.ObjectId(admin.userId) }, { $set: { name: 'แอดมินทดสอบ' } });
    customer = await registerUser(ctx, { name: 'ลูกค้าหลังร้าน', phone: '0811112222' });
    addressId = (
      (await http().post('/me/addresses').set(asCustomer()).send(address('bangkok')).expect(201))
        .body as { id: string }[]
    )[0]!.id;
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    rmSync(snapshotDir, { recursive: true, force: true });
  });

  describe('access', () => {
    it.each(ADMIN_ROUTES)(
      '%s %s: 401 without a token, 403 FORBIDDEN for a customer',
      async (method, path) => {
        await http()[method](path).send({}).expect(401);
        const res = await http()[method](path).set(asCustomer()).send({}).expect(403);
        expect((res.body as ApiError).code).toBe(ErrorCode.FORBIDDEN);
      },
    );
  });

  describe('orders', () => {
    it('moves one step at a time and records who did it', async () => {
      const id = await paidOrder();
      expect((await getOrder(id)).status).toBe('paid');

      // Skipping a step is not allowed.
      const skip = await move(id, { from: 'paid', status: 'delivered' }).expect(400);
      expect((skip.body as ApiError).code).toBe(ErrorCode.ORDER_TRANSITION_INVALID);

      const preparing = (await move(id, { from: 'paid', status: 'preparing' }).expect(200))
        .body as AdminOrder;
      expect(preparing.status).toBe('preparing');
      expect(preparing.statusHistory.at(-1)).toMatchObject({
        status: 'preparing',
        by: 'admin',
        byName: 'แอดมินทดสอบ',
        note: null,
      });

      // A second press with the old status loses (double click / two admins).
      const stale = await move(id, { from: 'paid', status: 'preparing' }).expect(409);
      expect(stale.body).toMatchObject({
        code: ErrorCode.ORDER_STATUS_CONFLICT,
        details: { current: 'preparing' },
      });

      await move(id, { from: 'preparing', status: 'out_for_delivery' }).expect(200);
      await move(id, { from: 'out_for_delivery', status: 'delivered' }).expect(200);
      const late = await move(id, { from: 'delivered', status: 'cancelled', reason: 'x' }).expect(
        400,
      );
      expect((late.body as ApiError).code).toBe(ErrorCode.ORDER_TRANSITION_INVALID);

      // The customer sees the new status in their timeline.
      const mine = (await http().get(`/me/orders/${id}`).set(asCustomer()).expect(200))
        .body as Order;
      expect(mine.status).toBe('delivered');
      expect(mine.statusHistory.map((h) => h.status)).toEqual([
        'pending_payment',
        'paid',
        'preparing',
        'out_for_delivery',
        'delivered',
      ]);
    });

    it('two concurrent advances: exactly one wins', async () => {
      const id = await paidOrder();
      const results = await Promise.all([
        move(id, { from: 'paid', status: 'preparing' }),
        move(id, { from: 'paid', status: 'preparing' }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        (await getOrder(id)).statusHistory.filter((h) => h.status === 'preparing'),
      ).toHaveLength(1);
    });

    it('steps back one status with a reason; the customer never sees the revert (M5.1)', async () => {
      const id = await paidOrder();
      const revert = (body: object) =>
        http().patch(`/admin/orders/${id}/revert`).set(asAdmin()).send(body);

      // Never back to pending_payment.
      const fromPaid = await revert({ from: 'paid', reason: 'กดผิด' }).expect(400);
      expect((fromPaid.body as ApiError).code).toBe(ErrorCode.ORDER_TRANSITION_INVALID);

      await move(id, { from: 'paid', status: 'preparing' }).expect(200);
      await move(id, { from: 'preparing', status: 'out_for_delivery' }).expect(200);

      // A reason is required.
      await revert({ from: 'out_for_delivery' }).expect(400);
      await revert({ from: 'out_for_delivery', reason: '   ' }).expect(400);

      const back = (
        await revert({ from: 'out_for_delivery', reason: 'กดผิด รถยังไม่ออก' }).expect(200)
      ).body as AdminOrder;
      expect(back.status).toBe('preparing');
      expect(back.statusHistory.at(-1)).toMatchObject({
        status: 'preparing',
        type: 'revert',
        by: 'admin',
        byName: 'แอดมินทดสอบ',
        note: 'กดผิด รถยังไม่ออก',
      });
      // The admin keeps the full history, forward steps included.
      expect(back.statusHistory.map((h) => [h.status, h.type])).toEqual([
        ['pending_payment', 'change'],
        ['paid', 'change'],
        ['preparing', 'change'],
        ['out_for_delivery', 'change'],
        ['preparing', 'revert'],
      ]);

      // A stale revert (double submit, or the order moved meanwhile) → 409 with the current status.
      const stale = await revert({ from: 'out_for_delivery', reason: 'อีกครั้ง' }).expect(409);
      expect(stale.body).toMatchObject({
        code: ErrorCode.ORDER_STATUS_CONFLICT,
        details: { current: 'preparing' },
      });

      // The customer's timeline follows the current status, without the revert.
      const mine = (await http().get(`/me/orders/${id}`).set(asCustomer()).expect(200))
        .body as Order;
      expect(mine.status).toBe('preparing');
      expect(mine.statusHistory.map((h) => h.status)).toEqual([
        'pending_payment',
        'paid',
        'preparing',
      ]);
      expect(mine.statusHistory[2]!.at).toBe(back.statusHistory[2]!.at);

      // Forward again works as before.
      await move(id, { from: 'preparing', status: 'out_for_delivery' }).expect(200);
    });

    it('two concurrent reverts: exactly one wins; cancelled and expired cannot be reverted', async () => {
      const id = await paidOrder();
      await move(id, { from: 'paid', status: 'preparing' }).expect(200);
      const results = await Promise.all(
        [1, 2].map(() =>
          http()
            .patch(`/admin/orders/${id}/revert`)
            .set(asAdmin())
            .send({ from: 'preparing', reason: 'กดซ้อน' }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const order = await getOrder(id);
      expect(order.status).toBe('paid');
      expect(order.statusHistory.filter((h) => h.type === 'revert')).toHaveLength(1);

      await move(id, { from: 'paid', status: 'cancelled', reason: 'ลูกค้าขอยกเลิก' }).expect(200);
      for (const from of ['cancelled', 'expired'] as const) {
        const res = await http()
          .patch(`/admin/orders/${id}/revert`)
          .set(asAdmin())
          .send({ from, reason: 'กู้คืน' })
          .expect(400);
        expect((res.body as ApiError).code).toBe(ErrorCode.ORDER_TRANSITION_INVALID);
      }
      expect((await getOrder(id)).status).toBe('cancelled');
    });

    it('cancelling needs a reason, returns the stems to their lots and flags a refund', async () => {
      const id = await paidOrder();
      const before = await getOrder(id);
      const lotIds = before.lotAllocations.map((a) => a.lotId);
      const held = await remaining(lotIds);

      const noReason = await move(id, { from: 'paid', status: 'cancelled' }).expect(400);
      expect((noReason.body as ApiError).code).toBe(ErrorCode.VALIDATION_ERROR);

      await move(id, { from: 'paid', status: 'preparing' }).expect(200);
      const cancelled = (
        await move(id, { from: 'preparing', status: 'cancelled', reason: 'ลูกค้าขอยกเลิก' }).expect(
          200,
        )
      ).body as AdminOrder;
      expect(cancelled).toMatchObject({
        status: 'cancelled',
        cancelReason: 'ลูกค้าขอยกเลิก',
        needsRefund: true,
        payment: { refundStatus: 'manual_required' },
      });
      expect(cancelled.statusHistory.at(-1)).toMatchObject({
        status: 'cancelled',
        note: 'ลูกค้าขอยกเลิก',
      });
      const back = await remaining(lotIds);
      before.lotAllocations.forEach((a, i) => expect(back[i]).toBe(held[i]! + a.qty));

      // Cancelling again restores nothing twice.
      await move(id, { from: 'preparing', status: 'cancelled', reason: 'again' }).expect(409);
      expect(await remaining(lotIds)).toEqual(back);

      // In the refund filter until it is marked refunded.
      const refunds = (
        await http().get('/admin/orders?needsRefund=true').set(asAdmin()).expect(200)
      ).body as AdminOrderPage;
      expect(refunds.items.map((o) => o.id)).toContain(id);
      const refunded = (
        await http()
          .patch(`/admin/orders/${id}/refund`)
          .set(asAdmin())
          .send({ refundStatus: 'refunded' })
          .expect(200)
      ).body as AdminOrder;
      expect(refunded).toMatchObject({ needsRefund: false, payment: { refundStatus: 'refunded' } });
      const again = await http()
        .patch(`/admin/orders/${id}/refund`)
        .set(asAdmin())
        .send({ refundStatus: 'refunded' })
        .expect(409);
      expect((again.body as ApiError).code).toBe(ErrorCode.ORDER_REFUND_NOT_REQUIRED);
    });

    it('a payment after expiry is flagged and can be filtered', async () => {
      const res = (
        await http()
          .post('/checkout')
          .set(asCustomer())
          .send({
            stems: [{ flowerId: flower('tulip').id, slot: 3 }],
            paperId: catalog.papers[0]!.id,
            ribbonId: catalog.ribbons[0]!.id,
            addressId,
            deliveryDate: deliveryDates()[0],
            deliverySlot: '12-15',
            snapshotImage: png(),
          })
          .expect(201)
      ).body as CheckoutResponse;
      await http().post(`/payments/mock/${res.mockPaymentId}/fail`).set(asCustomer()).expect(200);
      await http()
        .post(`/payments/mock/${res.mockPaymentId}/succeed`)
        .set(asCustomer())
        .expect(200);
      const order = await getOrder(res.orderId);
      expect(order).toMatchObject({
        status: 'expired',
        paidAfterExpiry: true,
        needsRefund: true,
        payment: { status: 'succeeded', refundStatus: 'manual_required' },
      });
      // Hidden from the default list (expired), shown with needsRefund.
      const all = (await http().get('/admin/orders').set(asAdmin()).expect(200))
        .body as AdminOrderPage;
      expect(all.items.map((o) => o.id)).not.toContain(res.orderId);
      const flagged = (
        await http().get('/admin/orders?needsRefund=true').set(asAdmin()).expect(200)
      ).body as AdminOrderPage;
      expect(flagged.items.find((o) => o.id === res.orderId)).toMatchObject({
        paidAfterExpiry: true,
      });
    });

    it('lists with filters, search and the nearest delivery first', async () => {
      const page = (await http().get('/admin/orders').set(asAdmin()).expect(200))
        .body as AdminOrderPage;
      expect(page.total).toBeGreaterThan(0);
      expect(page.items[0]).toMatchObject({
        customer: { email: customer.email },
        province: 'bangkok',
      });
      const byNo = (
        await http()
          .get(`/admin/orders?q=${encodeURIComponent(page.items[0]!.orderNo)}`)
          .set(asAdmin())
          .expect(200)
      ).body as AdminOrderPage;
      expect(byNo.items.map((o) => o.orderNo)).toEqual([page.items[0]!.orderNo]);
      const byEmail = (
        await http()
          .get(`/admin/orders?q=${encodeURIComponent(customer.email)}`)
          .set(asAdmin())
          .expect(200)
      ).body as AdminOrderPage;
      expect(byEmail.total).toBe(page.total);
      const none = (
        await http().get('/admin/orders?province=pathum_thani').set(asAdmin()).expect(200)
      ).body as AdminOrderPage;
      expect(none.total).toBe(0);
      const delivered = (
        await http().get('/admin/orders?status=delivered').set(asAdmin()).expect(200)
      ).body as AdminOrderPage;
      expect(delivered.items.every((o) => o.status === 'delivered')).toBe(true);
      await http().get('/admin/orders?sort=bogus').set(asAdmin()).expect(400);
    });
  });

  describe('lots', () => {
    it('writes stems off with a reason, never below zero, and then the lot cannot be deleted', async () => {
      const tulip = flower('tulip').id;
      const lot = (
        await http()
          .post(`/admin/flowers/${tulip}/lots`)
          .set(asAdmin())
          .send({ quantityReceived: 12, expiresAt: deliveryDates()[3], note: 'รับจากสวน' })
          .expect(201)
      ).body as StockLot;
      expect(lot).toMatchObject({ createdByName: 'แอดมินทดสอบ', wastedQty: 0, adjustments: [] });

      const adjusted = (
        await http()
          .post(`/admin/flowers/${tulip}/lots/${lot.id}/adjustments`)
          .set(asAdmin())
          .send({ qty: 3, reason: 'กลีบช้ำ' })
          .expect(201)
      ).body as StockLot;
      expect(adjusted).toMatchObject({
        quantityReceived: 12,
        quantityRemaining: 9,
        wastedQty: 3,
        adjustments: [{ qty: 3, reason: 'กลีบช้ำ', byName: 'แอดมินทดสอบ' }],
      });

      const tooMany = await http()
        .post(`/admin/flowers/${tulip}/lots/${lot.id}/adjustments`)
        .set(asAdmin())
        .send({ qty: 10, reason: 'เกิน' })
        .expect(409);
      expect(tooMany.body).toMatchObject({
        code: ErrorCode.LOT_ADJUST_EXCEEDS_REMAINING,
        details: { remaining: 9 },
      });
      await http()
        .post(`/admin/flowers/${tulip}/lots/${lot.id}/adjustments`)
        .set(asAdmin())
        .send({ qty: 1, reason: '' })
        .expect(400);

      const del = await http()
        .delete(`/admin/flowers/${tulip}/lots/${lot.id}`)
        .set(asAdmin())
        .expect(409);
      expect((del.body as ApiError).code).toBe(ErrorCode.LOT_IN_USE);
    });

    it('lists flowers with sellable-tomorrow, expiring and waste figures', async () => {
      const rows = (await http().get('/admin/flowers').set(asAdmin()).expect(200))
        .body as AdminFlowerRow[];
      const tulip = rows.find((r) => r.slug === 'tulip')!;
      const fromCatalog = (
        (await http().get('/catalog').expect(200)).body as CatalogResponse
      ).flowers.find((f) => f.slug === 'tulip')!;
      expect(tulip.stock.sellableTomorrow).toBe(fromCatalog.sellableStock);
      // The seed leaves a lot that expired yesterday with stems in it.
      expect(rows.some((r) => r.stock.expiredLeftoverQty > 0)).toBe(true);
    });
  });

  describe('options', () => {
    it('reorders every option of a type, and rejects a partial list', async () => {
      const papers = (await http().get('/admin/options?type=paper').set(asAdmin()).expect(200))
        .body as Option[];
      const reversed = papers.map((p) => p.id).reverse();
      const after = (
        await http()
          .post('/admin/options/reorder')
          .set(asAdmin())
          .send({ type: 'paper', ids: reversed })
          .expect(200)
      ).body as Option[];
      expect(after.map((o) => o.id)).toEqual(reversed);
      expect(after.map((o) => o.sortOrder)).toEqual(reversed.map((_, i) => i));
      const partial = await http()
        .post('/admin/options/reorder')
        .set(asAdmin())
        .send({ type: 'paper', ids: reversed.slice(1) })
        .expect(400);
      expect((partial.body as ApiError).code).toBe(ErrorCode.OPTION_REORDER_MISMATCH);
    });
  });

  describe('customers', () => {
    it('finds by name, email or phone with order totals', async () => {
      for (const q of ['ลูกค้าหลังร้าน', customer.email, '081-111-2222']) {
        const page = (
          await http()
            .get(`/admin/customers?q=${encodeURIComponent(q)}`)
            .set(asAdmin())
            .expect(200)
        ).body as AdminCustomerPage;
        expect(page.items.map((c) => c.id)).toEqual([customer.userId]);
        expect(page.items[0]!.orderCount).toBeGreaterThan(0);
      }
      const detail = (
        await http().get(`/admin/customers/${customer.userId}`).set(asAdmin()).expect(200)
      ).body as AdminCustomer;
      expect(detail.addresses).toHaveLength(1);
      expect(detail.orders.length).toBeGreaterThan(0);
    });

    it('lists confirmed accounts by default; sign-ups waiting for the link only when asked', async () => {
      const pending = await registerUnverified(ctx, { name: 'ยังไม่ยืนยัน' });
      const search = (extra = '') =>
        http()
          .get(`/admin/customers?q=${encodeURIComponent(pending.email)}${extra}`)
          .set(asAdmin())
          .expect(200)
          .then((res) => res.body as AdminCustomerPage);

      expect((await search()).items).toEqual([]);
      const waiting = (await search('&verification=unverified')).items;
      expect(waiting).toHaveLength(1);
      expect(waiting[0]).toMatchObject({ emailVerified: false, name: 'ยังไม่ยืนยัน' });
      const row = await ctx.connection
        .collection('users')
        .findOne({ email: pending.email }, { projection: { unverifiedExpiresAt: 1 } });
      expect(waiting[0]!.autoDeleteAt).toBe((row!.unverifiedExpiresAt as Date).toISOString());

      const confirmed = (
        await http()
          .get(`/admin/customers?q=${encodeURIComponent(customer.email)}&verification=unverified`)
          .set(asAdmin())
          .expect(200)
      ).body as AdminCustomerPage;
      expect(confirmed.items).toEqual([]);
      const detail = (
        await http().get(`/admin/customers/${customer.userId}`).set(asAdmin()).expect(200)
      ).body as AdminCustomer;
      expect(detail).toMatchObject({ emailVerified: true, autoDeleteAt: null });
    });

    it('edits name and phone', async () => {
      const updated = (
        await http()
          .patch(`/admin/customers/${customer.userId}`)
          .set(asAdmin())
          .send({ name: 'ลูกค้าแก้ชื่อ', phone: '0823334444' })
          .expect(200)
      ).body as AdminCustomer;
      expect(updated).toMatchObject({ name: 'ลูกค้าแก้ชื่อ', phone: '0823334444' });
    });

    it('disabling signs the account out at once and blocks login; an admin cannot disable themselves', async () => {
      const victim = await registerUser(ctx, { name: 'จะถูกระงับ' });
      await http().get('/me').set(bearer(victim.accessToken)).expect(200);
      await http()
        .patch(`/admin/customers/${victim.userId}`)
        .set(asAdmin())
        .send({ isDisabled: true })
        .expect(200);

      const me = await http().get('/me').set(bearer(victim.accessToken)).expect(403);
      expect((me.body as ApiError).code).toBe(ErrorCode.AUTH_ACCOUNT_DISABLED);
      await http().post('/auth/refresh').set('Cookie', victim.refreshCookie).expect(401);
      const login = await http()
        .post('/auth/login')
        .send({ email: victim.email, password: victim.password })
        .expect(403);
      expect((login.body as ApiError).code).toBe(ErrorCode.AUTH_ACCOUNT_DISABLED);

      // Enabled again: can sign in (the old sessions stay revoked).
      await http()
        .patch(`/admin/customers/${victim.userId}`)
        .set(asAdmin())
        .send({ isDisabled: false })
        .expect(200);
      const back = await http()
        .post('/auth/login')
        .send({ email: victim.email, password: victim.password })
        .expect(200);
      expect(refreshCookieOf(back)).toBeDefined();

      const self = await http()
        .patch(`/admin/customers/${admin.userId}`)
        .set(asAdmin())
        .send({ isDisabled: true })
        .expect(400);
      expect((self.body as ApiError).code).toBe(ErrorCode.ADMIN_SELF_DISABLE);
    });
  });

  describe('presets', () => {
    it('lists every customer’s presets by customer, renames and deletes', async () => {
      await http()
        .post('/me/presets')
        .set(asCustomer())
        .send({
          name: 'ช่อทดสอบหลังร้าน',
          stems: [{ flowerId: flower('tulip').id, slot: 3 }],
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
        })
        .expect(201);
      const page = (
        await http().get(`/admin/presets?customerId=${customer.userId}`).set(asAdmin()).expect(200)
      ).body as AdminPresetPage;
      expect(page.items).toHaveLength(1);
      const preset = page.items[0]!;
      expect(preset).toMatchObject({
        owner: { id: customer.userId },
        availability: { status: 'ok' },
        stemDetails: [{ slot: 3, name: { en: 'Tulip' } }],
      });
      expect(preset.availability.priceSatang).toBeGreaterThan(0);

      const renamed = (
        await http()
          .patch(`/admin/presets/${preset.id}`)
          .set(asAdmin())
          .send({ name: 'ชื่อใหม่' })
          .expect(200)
      ).body as AdminPreset;
      expect(renamed.name).toBe('ชื่อใหม่');
      await http().delete(`/admin/presets/${preset.id}`).set(asAdmin()).expect(204);
      await http().get(`/me/presets/${preset.id}`).set(asCustomer()).expect(404);
    });

    it('a paper switched off shows the preset as discontinued', async () => {
      const paper = catalog.papers.at(-1)!;
      await http()
        .post('/me/presets')
        .set(asCustomer())
        .send({
          name: 'กระดาษจะเลิกขาย',
          stems: [{ flowerId: flower('tulip').id, slot: 3 }],
          paperId: paper.id,
          ribbonId: catalog.ribbons[0]!.id,
        })
        .expect(201);
      await http()
        .patch(`/admin/options/${paper.id}`)
        .set(asAdmin())
        .send({ isActive: false })
        .expect(200);
      const page = (
        await http()
          .get(`/admin/presets?q=${encodeURIComponent('กระดาษจะเลิกขาย')}`)
          .set(asAdmin())
          .expect(200)
      ).body as AdminPresetPage;
      expect(page.items[0]!.availability).toMatchObject({
        status: 'discontinued',
        paper: { optionId: paper.id },
      });
      await http()
        .patch(`/admin/options/${paper.id}`)
        .set(asAdmin())
        .send({ isActive: true })
        .expect(200);
    });
  });

  describe('delivery zones', () => {
    it('a switched-off zone is refused at checkout with DELIVERY_ZONE_CLOSED and its province', async () => {
      const zones = (await http().get('/admin/delivery-zones').set(asAdmin()).expect(200)).body as {
        id: string;
        province: string;
      }[];
      const pathum = zones.find((z) => z.province === 'pathum_thani')!;
      const other = await registerUser(ctx, { name: 'ปทุม' });
      const otherAddress = (
        (
          await http()
            .post('/me/addresses')
            .set(bearer(other.accessToken))
            .send(address('pathum_thani'))
            .expect(201)
        ).body as { id: string }[]
      )[0]!.id;
      await http()
        .patch(`/admin/delivery-zones/${pathum.id}`)
        .set(asAdmin())
        .send({ isActive: false })
        .expect(200);
      const res = await http()
        .post('/checkout')
        .set(bearer(other.accessToken))
        .send({
          stems: [{ flowerId: flower('tulip').id, slot: 3 }],
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
          addressId: otherAddress,
          deliveryDate: deliveryDates()[0],
          deliverySlot: '09-12',
          snapshotImage: png(),
        })
        .expect(409);
      expect(res.body).toMatchObject({
        code: ErrorCode.DELIVERY_ZONE_CLOSED,
        details: { province: 'pathum_thani' },
      });
      // Nothing was reserved.
      expect(
        await ctx.connection
          .collection('orders')
          .countDocuments({ userId: new Types.ObjectId(other.userId) }),
      ).toBe(0);
      await http()
        .patch(`/admin/delivery-zones/${pathum.id}`)
        .set(asAdmin())
        .send({ isActive: true })
        .expect(200);
      await paidOrder(other, otherAddress);
    });
  });

  describe('dashboard', () => {
    it('answers every card, sales counted on the day they were paid', async () => {
      const d = (await http().get('/admin/dashboard').set(asAdmin()).expect(200)).body as Dashboard;
      expect(d.today).toBe(todayInBusinessTz());
      expect(d.salesByDay).toHaveLength(30);
      expect(d.salesByDay.at(-1)!.date).toBe(d.today);
      // Paid orders of this run (cancelled ones excluded) were all paid today.
      expect(d.sales.today.orders).toBeGreaterThan(0);
      expect(d.sales.today.totalSatang).toBe(d.salesByDay.at(-1)!.totalSatang);
      expect(d.sales.last7Days.totalSatang).toBeGreaterThanOrEqual(d.sales.today.totalSatang);
      expect(d.ordersByStatus.map((s) => s.status)).toContain('cancelled');
      expect(d.topFlowers[0]).toMatchObject({ name: { en: 'Tulip' } });
      expect(d.waste.stems).toBeGreaterThan(0);
      expect(d.waste.writtenOffStems).toBeGreaterThanOrEqual(3);
      expect(d.newCustomers.last7Days).toBeGreaterThan(0);
      expect(d.refunds.count).toBeGreaterThan(0);
    });
  });
});
