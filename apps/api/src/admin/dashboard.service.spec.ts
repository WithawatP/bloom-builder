import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { startOfBusinessDay } from '@bloom-builder/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { type Model, Types } from 'mongoose';
import { Flower, FlowerSchema } from '../flowers/flower.schema';
import { Order, OrderSchema } from '../orders/order.schema';
import { ReservationReleaseGate } from '../stock/reservation-release.gate';
import { SellableStockService } from '../stock/sellable-stock.service';
import { StockLot, StockLotSchema } from '../stock/stock-lot.schema';
import { User, UserSchema } from '../users/user.schema';
import { DashboardService, dayRange, sumLastDays } from './dashboard.service';

describe('dashboard helpers', () => {
  it('dayRange: n days ending today, oldest first, across a month end', () => {
    expect(dayRange('2026-12-02', 4)).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });

  it('sumLastDays: today plus the n−1 days before it', () => {
    const byDay = [
      { date: '2026-11-13', totalSatang: 100, orders: 1 },
      { date: '2026-11-14', totalSatang: 200, orders: 2 },
      { date: '2026-11-20', totalSatang: 400, orders: 4 },
    ];
    expect(sumLastDays(byDay, '2026-11-20', 1)).toEqual({ totalSatang: 400, orders: 4 });
    expect(sumLastDays(byDay, '2026-11-20', 7)).toEqual({ totalSatang: 600, orders: 6 });
    expect(sumLastDays(byDay, '2026-11-20', 8)).toEqual({ totalSatang: 700, orders: 7 });
  });
});

describe('DashboardService (in-memory replica set rs0)', () => {
  let replSet: MongoMemoryReplSet;
  let moduleRef: TestingModule;
  let service: DashboardService;
  let orders: Model<Order>;
  let users: Model<User>;
  let flowers: Model<Flower>;
  let lots: Model<StockLot>;

  /** 10:00 on Fri 20 Nov 2026 in Bangkok. */
  const now = new Date('2026-11-20T10:00:00+07:00');
  const at = (iso: string) => new Date(iso);
  const url = () => null;

  const rose = new Types.ObjectId();
  const tulip = new Types.ObjectId();
  const daisy = new Types.ObjectId();
  const customer = new Types.ObjectId();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(replSet.getUri('dashboard_test')),
        MongooseModule.forFeature([
          { name: Order.name, schema: OrderSchema },
          { name: User.name, schema: UserSchema },
          { name: Flower.name, schema: FlowerSchema },
          { name: StockLot.name, schema: StockLotSchema },
        ]),
      ],
      providers: [DashboardService, SellableStockService, ReservationReleaseGate],
    }).compile();
    service = moduleRef.get(DashboardService);
    orders = moduleRef.get(getModelToken(Order.name));
    users = moduleRef.get(getModelToken(User.name));
    flowers = moduleRef.get(getModelToken(Flower.name));
    lots = moduleRef.get(getModelToken(StockLot.name));

    const flower = (
      _id: Types.ObjectId,
      slug: string,
      en: string,
      price: number,
      isActive = true,
    ) => ({
      _id,
      slug,
      name: { th: en, en },
      pricePerStemSatang: price,
      colorHex: '#e2a49c',
      modelKey: slug,
      isActive,
    });
    await flowers.create([
      flower(rose, 'rose', 'Rose', 5_000),
      flower(tulip, 'tulip', 'Tulip', 3_000),
      flower(daisy, 'daisy', 'Daisy', 2_000, false),
    ]);

    const lot = (flowerId: Types.ObjectId, expires: string, left: number, extra = {}) => ({
      flowerId,
      quantityReceived: 50,
      quantityRemaining: left,
      receivedAt: at('2026-11-01T08:00:00+07:00'),
      expiresAt: startOfBusinessDay(expires),
      ...extra,
    });
    await lots.collection.insertMany([
      // Rose: 4 sellable tomorrow, expiring within 2 days.
      lot(rose, '2026-11-21', 4, {
        adjustments: [{ qty: 2, reason: 'wilted', at: at('2026-11-19T09:00:00+07:00'), by: null }],
      }),
      // Tulip: expired yesterday with 6 stems left (waste, 6 × ฿30).
      lot(tulip, '2026-11-19', 6),
      // Tulip: expired long ago, outside the 30-day window.
      lot(tulip, '2026-10-01', 9),
      // Tulip: fresh, 30 left (not low).
      lot(tulip, '2026-11-30', 30),
    ]);

    const user = (email: string, created: string, role = 'customer') => ({
      email,
      name: email.split('@')[0],
      role,
      locale: 'th',
      isDisabled: false,
      addresses: [],
      emailVerifiedAt: at(created),
      createdAt: at(created),
      updatedAt: at(created),
    });
    await users.collection.insertMany([
      { _id: customer, ...user('two-days@example.com', '2026-11-18T12:00:00+07:00') },
      user('twenty-days@example.com', '2026-11-01T12:00:00+07:00'),
      user('old@example.com', '2026-09-01T12:00:00+07:00'),
      user('admin@example.com', '2026-11-20T08:00:00+07:00', 'admin'),
      // A sign-up that never opened its confirmation link is not a customer yet.
      {
        ...user('unconfirmed@example.com', '2026-11-19T12:00:00+07:00'),
        emailVerifiedAt: null,
        unverifiedExpiresAt: at('2026-11-26T12:00:00+07:00'),
      },
    ]);

    let n = 0;
    const order = (
      status: string,
      paidAt: string | null,
      totalSatang: number,
      stems: { flowerId: Types.ObjectId; unitPriceSatang: number }[],
      payment: Record<string, unknown> = {},
    ) => {
      n += 1;
      return {
        orderNo: `BB-20261120-${String(n).padStart(4, '0')}`,
        userId: customer,
        status,
        stems: stems.map((s, slot) => ({
          ...s,
          name: { th: 'x', en: 'x' },
          colorHex: '#000000',
          slot,
        })),
        lotAllocations: [],
        paper: {
          optionId: new Types.ObjectId(),
          name: { th: 'p', en: 'p' },
          colorHex: '#ffffff',
          priceSatang: 0,
        },
        ribbon: {
          optionId: new Types.ObjectId(),
          name: { th: 'r', en: 'r' },
          colorHex: '#ffffff',
          priceSatang: 0,
        },
        pricing: {
          stemsSatang: 0,
          paperSatang: 0,
          ribbonSatang: 0,
          arrangementSatang: 0,
          deliverySatang: 0,
          totalSatang,
        },
        delivery: {
          address: {
            label: 'a',
            recipientName: 'a',
            recipientPhone: '0812345678',
            line1: 'a',
            subdistrict: 'a',
            district: 'a',
            province: 'bangkok',
            postcode: '10110',
          },
          date: '2026-11-21',
          slot: '09-12',
        },
        payment: {
          provider: 'mock',
          paymentIntentId: `mock_${n}`,
          status: paidAt ? 'succeeded' : 'pending',
          paidAt: paidAt ? at(paidAt) : null,
          ...payment,
        },
        reservationExpiresAt: at('2026-11-20T10:15:00+07:00'),
        statusHistory: [],
        createdAt: now,
        updatedAt: now,
      };
    };
    const R = { flowerId: rose, unitPriceSatang: 5_000 };
    const T = { flowerId: tulip, unitPriceSatang: 3_000 };
    await orders.collection.insertMany([
      // Today — 00:30 in Bangkok is still 19 Nov in UTC: must count as today.
      order('paid', '2026-11-20T00:30:00+07:00', 30_000, [R, R]),
      // 3 days ago.
      order('delivered', '2026-11-17T15:00:00+07:00', 20_000, [T, T, R]),
      // 10 days ago.
      order('preparing', '2026-11-10T11:00:00+07:00', 10_000, [T]),
      // Not sales: cancelled (refund owed), paid 31 days ago, expired (paid late), pending.
      order('cancelled', '2026-11-20T09:00:00+07:00', 99_000, [R], {
        refundStatus: 'manual_required',
      }),
      order('delivered', '2026-10-20T09:00:00+07:00', 77_000, [R]),
      order('expired', '2026-11-20T09:30:00+07:00', 55_000, [T]),
      order('pending_payment', null, 11_000, [T]),
    ]);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await replSet?.stop();
  });

  it('sales: paid and later, not cancelled, by the Bangkok day they were paid', async () => {
    const d = await service.get(url, now);
    expect(d.today).toBe('2026-11-20');
    expect(d.sales.today).toEqual({ totalSatang: 30_000, orders: 1 });
    expect(d.sales.last7Days).toEqual({ totalSatang: 50_000, orders: 2 });
    expect(d.sales.last30Days).toEqual({ totalSatang: 60_000, orders: 3 });
    expect(d.salesByDay).toHaveLength(30);
    expect(d.salesByDay[0]!.date).toBe('2026-10-22');
    expect(d.salesByDay.find((x) => x.date === '2026-11-17')).toEqual({
      date: '2026-11-17',
      totalSatang: 20_000,
      orders: 1,
    });
    expect(d.salesByDay.find((x) => x.date === '2026-11-19')!.orders).toBe(0);
  });

  it('orders by status, every status listed', async () => {
    const d = await service.get(url, now);
    expect(Object.fromEntries(d.ordersByStatus.map((s) => [s.status, s.count]))).toEqual({
      pending_payment: 1,
      paid: 1,
      preparing: 1,
      out_for_delivery: 0,
      delivered: 2,
      cancelled: 1,
      expired: 1,
    });
  });

  it('top flowers over the last 30 days, by stems sold', async () => {
    const d = await service.get(url, now);
    expect(d.topFlowers.map((f) => [f.name.en, f.stems, f.revenueSatang])).toEqual([
      ['Rose', 3, 15_000],
      ['Tulip', 3, 9_000],
    ]);
  });

  it('low stock, expiring lots and waste', async () => {
    const d = await service.get(url, now);
    // Daisy is not on sale; tulip has 30 fresh stems.
    expect(d.lowStock.map((f) => [f.name.en, f.sellableTomorrow])).toEqual([['Rose', 4]]);
    expect(d.expiringLots.map((l) => [l.name.en, l.expiresAt, l.quantityRemaining])).toEqual([
      ['Rose', '2026-11-21', 4],
    ]);
    expect(d.waste).toMatchObject({ stems: 6, valueSatang: 18_000, writtenOffStems: 2 });
    expect(d.waste.lots.map((l) => l.expiresAt)).toEqual(['2026-11-19']);
  });

  it('new customers (confirmed, not admins) and refunds owed', async () => {
    const d = await service.get(url, now);
    expect(d.newCustomers.last7Days).toBe(1);
    expect(d.newCustomers.last30Days).toBe(2);
    expect(d.newCustomers.recent[0]!.email).toBe('two-days@example.com');
    // The cancelled order and the late payment.
    expect(d.refunds.count).toBe(2);
    expect(d.refunds.totalSatang).toBe(99_000 + 55_000);
  });
});
