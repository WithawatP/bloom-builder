import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  addDays,
  type AdminFlowerRow,
  type AdminFlowerStock,
  catalogStockDate,
  type Flower as FlowerDto,
  LOT_EXPIRING_SOON_DAYS,
  startOfBusinessDay,
  toBusinessDate,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import type { Model, Types } from 'mongoose';
import { ReservationReleaseGate } from './reservation-release.gate';
import { StockLot } from './stock-lot.schema';

const EMPTY: AdminFlowerStock = {
  sellableTomorrow: 0,
  expiringSoonQty: 0,
  expiringSoonLots: 0,
  expiredLeftoverQty: 0,
  nextExpiry: null,
};

/**
 * Stock figures per flower for the admin flowers table (M5): sellable tomorrow (docs/SPEC.md §3,
 * the number the builder shows), stems expiring within LOT_EXPIRING_SOON_DAYS, and stems left in
 * expired lots (waste). One aggregation over the lots that still hold stems.
 */
@Injectable()
export class FlowerStockService {
  constructor(
    @InjectModel(StockLot.name) private readonly lots: Model<StockLot>,
    private readonly gate: ReservationReleaseGate,
  ) {}

  async figures(now: Date = new Date()): Promise<Map<string, AdminFlowerStock>> {
    await this.gate.beforeStockRead();
    const today = todayInBusinessTz(now);
    const tomorrow = startOfBusinessDay(catalogStockDate(now));
    const todayStart = startOfBusinessDay(today);
    const soonEnd = startOfBusinessDay(addDays(today, LOT_EXPIRING_SOON_DAYS));
    const rows = await this.lots.aggregate<{
      _id: Types.ObjectId;
      sellableTomorrow: number;
      expiringSoonQty: number;
      expiringSoonLots: number;
      expiredLeftoverQty: number;
      nextExpiry: Date | null;
    }>([
      { $match: { quantityRemaining: { $gt: 0 } } },
      {
        $group: {
          _id: '$flowerId',
          sellableTomorrow: {
            $sum: { $cond: [{ $gte: ['$expiresAt', tomorrow] }, '$quantityRemaining', 0] },
          },
          expiringSoonQty: {
            $sum: {
              $cond: [
                {
                  $and: [{ $gte: ['$expiresAt', todayStart] }, { $lte: ['$expiresAt', soonEnd] }],
                },
                '$quantityRemaining',
                0,
              ],
            },
          },
          expiringSoonLots: {
            $sum: {
              $cond: [
                {
                  $and: [{ $gte: ['$expiresAt', todayStart] }, { $lte: ['$expiresAt', soonEnd] }],
                },
                1,
                0,
              ],
            },
          },
          expiredLeftoverQty: {
            $sum: { $cond: [{ $lt: ['$expiresAt', todayStart] }, '$quantityRemaining', 0] },
          },
          nextExpiry: {
            $min: { $cond: [{ $gte: ['$expiresAt', todayStart] }, '$expiresAt', null] },
          },
        },
      },
    ]);
    return new Map(
      rows.map((r) => [
        r._id.toHexString(),
        {
          sellableTomorrow: r.sellableTomorrow,
          expiringSoonQty: r.expiringSoonQty,
          expiringSoonLots: r.expiringSoonLots,
          expiredLeftoverQty: r.expiredLeftoverQty,
          nextExpiry: r.nextExpiry ? toBusinessDate(r.nextExpiry) : null,
        },
      ]),
    );
  }

  async withStock(flowers: readonly FlowerDto[], now?: Date): Promise<AdminFlowerRow[]> {
    const figures = await this.figures(now);
    return flowers.map((f) => ({ ...f, stock: figures.get(f.id) ?? EMPTY }));
  }
}
