import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { type Model, Types } from 'mongoose';
import { Flower, FlowerSchema } from '../flowers/flower.schema';
import { Order, OrderSchema } from '../orders/order.schema';
import { ReservationReleaseGate } from '../stock/reservation-release.gate';
import { SellableStockService } from '../stock/sellable-stock.service';
import { StockLot, StockLotSchema } from '../stock/stock-lot.schema';
import { User, UserSchema } from '../users/user.schema';
import { DashboardService } from './dashboard.service';

// M5.4: the daily series behind the dashboard charts (salesByDay, 7/30 days). Only paid orders
// count (never pending_payment, expired or cancelled, even with a paidAt), each on the Asia/Bangkok
// day it was paid: 23:59 and 00:00 Bangkok fall on different days, though both are the same UTC day.
describe('dashboard daily series', () => {
  let replSet: MongoMemoryReplSet;
  let moduleRef: TestingModule;
  let service: DashboardService;
  let orders: Model<Order>;

  /** 10:00 on Wed 25 Nov 2026 in Bangkok. */
  const now = new Date('2026-11-25T10:00:00+07:00');

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(replSet.getUri('dashboard_series_test')),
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

    let n = 0;
    const order = (status: string, paidAt: string | null, totalSatang: number) => {
      n += 1;
      return {
        orderNo: `BB-20261125-${String(n).padStart(4, '0')}`,
        userId: new Types.ObjectId(),
        status,
        stems: [],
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
          date: '2026-11-26',
          slot: '09-12',
        },
        reservationExpiresAt: now,
        pricing: {
          stemsSatang: 0,
          paperSatang: 0,
          ribbonSatang: 0,
          arrangementSatang: 0,
          deliverySatang: 0,
          totalSatang,
        },
        payment: {
          provider: 'mock',
          paymentIntentId: `mock_${n}`,
          status: paidAt ? 'succeeded' : 'pending',
          paidAt: paidAt ? new Date(paidAt) : null,
          refundStatus: 'none',
        },
        statusHistory: [],
        createdAt: now,
        updatedAt: now,
      };
    };
    await orders.collection.insertMany([
      // 23:59 on 23 Nov Bangkok (16:59 UTC) and 00:00 on 24 Nov Bangkok (17:00 UTC on the 23rd).
      order('paid', '2026-11-23T23:59:59+07:00', 10_000),
      order('delivered', '2026-11-24T00:00:00+07:00', 20_000),
      // Today, two orders.
      order('out_for_delivery', '2026-11-25T08:00:00+07:00', 30_000),
      order('preparing', '2026-11-25T09:00:00+07:00', 40_000),
      // First day of the 30-day window (26 Oct) at 00:00 Bangkok counts; a second earlier does not.
      order('delivered', '2026-10-27T00:00:00+07:00', 1_000),
      order('delivered', '2026-10-26T23:59:59+07:00', 2_000),
      // Never sales, even with a payment time.
      order('pending_payment', '2026-11-25T09:30:00+07:00', 500_000),
      order('pending_payment', null, 500_000),
      order('expired', '2026-11-24T12:00:00+07:00', 500_000),
      order('cancelled', '2026-11-24T12:00:00+07:00', 500_000),
    ]);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await replSet?.stop();
  });

  it('30 Bangkok days ending today, oldest first, every day present', async () => {
    const d = await service.get(() => null, now);
    expect(d.salesByDay.map((x) => x.date).at(0)).toBe('2026-10-27');
    expect(d.salesByDay.map((x) => x.date).at(-1)).toBe('2026-11-25');
    expect(new Set(d.salesByDay.map((x) => x.date)).size).toBe(30);
  });

  it('splits 23:59 and 00:00 Bangkok into their own days', async () => {
    const d = await service.get(() => null, now);
    const day = (date: string) => d.salesByDay.find((x) => x.date === date);
    expect(day('2026-11-23')).toEqual({ date: '2026-11-23', totalSatang: 10_000, orders: 1 });
    expect(day('2026-11-24')).toEqual({ date: '2026-11-24', totalSatang: 20_000, orders: 1 });
    expect(day('2026-11-25')).toEqual({ date: '2026-11-25', totalSatang: 70_000, orders: 2 });
    // The window starts at 00:00 Bangkok on its first day.
    expect(day('2026-10-27')).toEqual({ date: '2026-10-27', totalSatang: 1_000, orders: 1 });
  });

  it('never counts pending_payment, expired or cancelled orders', async () => {
    const d = await service.get(() => null, now);
    const total = d.salesByDay.reduce((sum, x) => sum + x.totalSatang, 0);
    expect(total).toBe(101_000);
    expect(d.sales.last7Days).toEqual({ totalSatang: 100_000, orders: 4 });
    expect(d.sales.last30Days).toEqual({ totalSatang: 101_000, orders: 5 });
  });
});
