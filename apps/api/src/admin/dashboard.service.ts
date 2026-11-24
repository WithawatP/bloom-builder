import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  addDays,
  BUSINESS_TIME_ZONE,
  catalogStockDate,
  type Dashboard,
  type DashboardLot,
  DASHBOARD_SALES_DAYS,
  DASHBOARD_TOP_FLOWERS,
  LOT_EXPIRING_SOON_DAYS,
  LOW_STOCK_STEMS,
  ORDER_STATUSES,
  SALES_ORDER_STATUSES,
  type SalesFigure,
  startOfBusinessDay,
  todayInBusinessTz,
  toBusinessDate,
} from '@bloom-builder/shared';
import type { Model, Types } from 'mongoose';
import { Flower, type LeanFlower } from '../flowers/flower.schema';
import type { SnapshotUrl } from '../orders/order.mapper';
import { type LeanOrder, Order } from '../orders/order.schema';
import { SellableStockService } from '../stock/sellable-stock.service';
import { type LeanStockLot, StockLot } from '../stock/stock-lot.schema';
import { User } from '../users/user.schema';
import { NEEDS_REFUND_FILTER, toAdminOrderSummary, UNKNOWN_PERSON } from './admin-order.mapper';

const RECENT = 5;

/** `n` calendar days ending `today` (inclusive), oldest first. */
export function dayRange(today: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

/** Sums the daily figures of the last `n` days (today included). */
export function sumLastDays(
  byDay: readonly (SalesFigure & { date: string })[],
  today: string,
  n: number,
): SalesFigure {
  const from = addDays(today, -(n - 1));
  return byDay
    .filter((d) => d.date >= from && d.date <= today)
    .reduce(
      (acc, d) => ({ totalSatang: acc.totalSatang + d.totalSatang, orders: acc.orders + d.orders }),
      {
        totalSatang: 0,
        orders: 0,
      },
    );
}

/**
 * GET /admin/dashboard (docs/SPEC.md §8 Dashboard). Computed on each request — no cron, so it
 * works the same on any host (Vercel, Railway, a laptop). Calendar days are Asia/Bangkok. Sales =
 * orders paid and later, not cancelled, counted on the day they were paid.
 */
@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Flower.name) private readonly flowers: Model<Flower>,
    @InjectModel(StockLot.name) private readonly lots: Model<StockLot>,
    private readonly stock: SellableStockService,
  ) {}

  async get(snapshotUrl: SnapshotUrl, now: Date = new Date()): Promise<Dashboard> {
    const today = todayInBusinessTz(now);
    const days = dayRange(today, DASHBOARD_SALES_DAYS);
    const windowStart = startOfBusinessDay(days[0]!);

    const [salesRows, statusRows, topRows, flowerRows, waste, expiring, customers, refunds] =
      await Promise.all([
        this.orders.aggregate<{ _id: string; totalSatang: number; orders: number }>([
          {
            $match: {
              status: { $in: [...SALES_ORDER_STATUSES] },
              'payment.paidAt': { $gte: windowStart },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$payment.paidAt',
                  timezone: BUSINESS_TIME_ZONE,
                },
              },
              totalSatang: { $sum: '$pricing.totalSatang' },
              orders: { $sum: 1 },
            },
          },
        ]),
        this.orders.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        this.orders.aggregate<{ _id: Types.ObjectId; stems: number; revenueSatang: number }>([
          {
            $match: {
              status: { $in: [...SALES_ORDER_STATUSES] },
              'payment.paidAt': { $gte: windowStart },
            },
          },
          { $unwind: '$stems' },
          {
            $group: {
              _id: '$stems.flowerId',
              stems: { $sum: 1 },
              revenueSatang: { $sum: '$stems.unitPriceSatang' },
            },
          },
          { $sort: { stems: -1, revenueSatang: -1, _id: 1 } },
          { $limit: DASHBOARD_TOP_FLOWERS },
        ]),
        this.flowers.find().lean<LeanFlower[]>(),
        this.waste(today, windowStart),
        this.lots
          .find({
            quantityRemaining: { $gt: 0 },
            expiresAt: {
              $gte: startOfBusinessDay(today),
              $lte: startOfBusinessDay(addDays(today, LOT_EXPIRING_SOON_DAYS)),
            },
          })
          .sort({ expiresAt: 1, receivedAt: 1 })
          .lean<LeanStockLot[]>(),
        this.newCustomers(today, now),
        this.refunds(snapshotUrl),
      ]);

    const flowerOf = new Map(flowerRows.map((f) => [f._id.toHexString(), f]));
    const ref = (id: Types.ObjectId) => {
      const f = flowerOf.get(id.toHexString());
      return {
        flowerId: id.toHexString(),
        name: f ? { th: f.name.th, en: f.name.en } : { th: '—', en: '—' },
        colorHex: f?.colorHex ?? '#bdb6ab',
      };
    };
    const lotRef = (l: LeanStockLot): DashboardLot => ({
      ...ref(l.flowerId),
      lotId: l._id.toHexString(),
      expiresAt: toBusinessDate(l.expiresAt),
      quantityRemaining: l.quantityRemaining,
    });

    const salesOf = new Map(salesRows.map((r) => [r._id, r]));
    const salesByDay = days.map((date) => ({
      date,
      totalSatang: salesOf.get(date)?.totalSatang ?? 0,
      orders: salesOf.get(date)?.orders ?? 0,
    }));

    const onSale = flowerRows.filter((f) => f.isActive && !f.deletedAt);
    const sellable = await this.stock.forFlowers(
      onSale.map((f) => f._id),
      catalogStockDate(now),
    );
    const lowStock = onSale
      .map((f) => ({ ...ref(f._id), sellableTomorrow: sellable.get(f._id.toHexString()) ?? 0 }))
      .filter((f) => f.sellableTomorrow < LOW_STOCK_STEMS)
      .sort((a, b) => a.sellableTomorrow - b.sellableTomorrow);

    const statusCount = new Map(statusRows.map((r) => [r._id, r.count]));

    return {
      today,
      sales: {
        today: sumLastDays(salesByDay, today, 1),
        last7Days: sumLastDays(salesByDay, today, 7),
        last30Days: sumLastDays(salesByDay, today, DASHBOARD_SALES_DAYS),
      },
      salesByDay,
      ordersByStatus: ORDER_STATUSES.map((status) => ({
        status,
        count: statusCount.get(status) ?? 0,
      })),
      topFlowers: topRows.map((r) => ({
        ...ref(r._id),
        stems: r.stems,
        revenueSatang: r.revenueSatang,
      })),
      lowStock,
      expiringLots: expiring.map(lotRef),
      waste: {
        stems: waste.lots.reduce((sum, l) => sum + l.quantityRemaining, 0),
        valueSatang: waste.lots.reduce(
          (sum, l) =>
            sum +
            l.quantityRemaining * (flowerOf.get(l.flowerId.toHexString())?.pricePerStemSatang ?? 0),
          0,
        ),
        lots: waste.lots.map(lotRef),
        writtenOffStems: waste.writtenOff,
      },
      newCustomers: customers,
      refunds,
    };
  }

  /**
   * Stems left in lots that expired during the window (they can no longer be sold), and stems
   * written off by hand during the window.
   */
  private async waste(
    today: string,
    windowStart: Date,
  ): Promise<{ lots: LeanStockLot[]; writtenOff: number }> {
    const [lots, adjusted] = await Promise.all([
      this.lots
        .find({
          quantityRemaining: { $gt: 0 },
          expiresAt: { $gte: windowStart, $lt: startOfBusinessDay(today) },
        })
        .sort({ expiresAt: -1 })
        .lean<LeanStockLot[]>(),
      this.lots.aggregate<{ _id: null; n: number }>([
        { $match: { 'adjustments.at': { $gte: windowStart } } },
        { $unwind: '$adjustments' },
        { $match: { 'adjustments.at': { $gte: windowStart } } },
        { $group: { _id: null, n: { $sum: '$adjustments.qty' } } },
      ]),
    ]);
    return { lots, writtenOff: adjusted[0]?.n ?? 0 };
  }

  private async newCustomers(today: string, now: Date): Promise<Dashboard['newCustomers']> {
    const since = (n: number) => startOfBusinessDay(addDays(today, -(n - 1)));
    // Unconfirmed sign-ups are not customers yet (and vanish after the TTL).
    const verified = { role: 'customer' as const, emailVerifiedAt: { $ne: null } };
    const filter = (n: number) => ({ ...verified, createdAt: { $gte: since(n), $lte: now } });
    const [last7Days, last30Days, recent] = await Promise.all([
      this.users.countDocuments(filter(7)),
      this.users.countDocuments(filter(DASHBOARD_SALES_DAYS)),
      this.users
        .find(verified, { name: 1, email: 1, createdAt: 1 })
        .sort({ createdAt: -1, _id: -1 })
        .limit(RECENT)
        .lean<{ _id: Types.ObjectId; name: string; email: string; createdAt: Date }[]>(),
    ]);
    return {
      last7Days,
      last30Days,
      recent: recent.map((u) => ({
        id: u._id.toHexString(),
        name: u.name,
        email: u.email,
        createdAt: u.createdAt.toISOString(),
      })),
    };
  }

  private async refunds(snapshotUrl: SnapshotUrl): Promise<Dashboard['refunds']> {
    const rows = await this.orders
      .find(NEEDS_REFUND_FILTER)
      .sort({ updatedAt: -1, _id: -1 })
      .lean<LeanOrder[]>();
    const recent = rows.slice(0, RECENT);
    const owners = await this.users
      .find({ _id: { $in: recent.map((o) => o.userId) } }, { name: 1, email: 1 })
      .lean<{ _id: Types.ObjectId; name: string; email: string }[]>();
    const ownerOf = new Map(
      owners.map((u) => [
        u._id.toHexString(),
        { id: u._id.toHexString(), name: u.name, email: u.email },
      ]),
    );
    return {
      count: rows.length,
      totalSatang: rows.reduce((sum, o) => sum + o.pricing.totalSatang, 0),
      recent: recent.map((o) =>
        toAdminOrderSummary(
          o,
          ownerOf.get(o.userId.toHexString()) ?? UNKNOWN_PERSON(o.userId),
          snapshotUrl,
        ),
      ),
    };
  }
}
