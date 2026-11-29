import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type IsoDate, startOfBusinessDay } from '@bloom-builder/shared';
import { type ClientSession, type Model, Types } from 'mongoose';
import { ReservationReleaseGate } from './reservation-release.gate';
import { StockLot } from './stock-lot.schema';

export interface StockQueryOptions {
  /**
   * Run inside a transaction (checkout / allocation in M4). The caller then releases overdue
   * reservations itself, in that transaction.
   */
  session?: ClientSession;
}

/**
 * "Sellable stock" (docs/SPEC.md §3): Σ quantityRemaining of a flower's lots whose
 * expiresAt >= the delivery date — the stems must still be fresh on the day they are delivered.
 * Catalog/builder callers pass `catalogStockDate()` (tomorrow); checkout passes the real date.
 * Overdue reservations are released first (M7, ReservationReleaseGate).
 */
@Injectable()
export class SellableStockService {
  constructor(
    @InjectModel(StockLot.name) private readonly lots: Model<StockLot>,
    private readonly gate: ReservationReleaseGate,
  ) {}

  async forFlower(
    flowerId: string | Types.ObjectId,
    deliveryDate: IsoDate,
    options: StockQueryOptions = {},
  ): Promise<number> {
    const map = await this.forFlowers([flowerId], deliveryDate, options);
    return map.get(String(flowerId)) ?? 0;
  }

  /** Sellable stock per flower id (hex string). Flowers without sellable lots map to 0. */
  async forFlowers(
    flowerIds: readonly (string | Types.ObjectId)[],
    deliveryDate: IsoDate,
    options: StockQueryOptions = {},
  ): Promise<Map<string, number>> {
    const ids = flowerIds.map((id) => new Types.ObjectId(id));
    const result = new Map<string, number>(ids.map((id) => [id.toHexString(), 0]));
    if (ids.length === 0) return result;
    if (!options.session) await this.gate.beforeStockRead();

    const rows = await this.lots
      .aggregate<{ _id: Types.ObjectId; total: number }>([
        {
          $match: {
            flowerId: { $in: ids },
            expiresAt: { $gte: startOfBusinessDay(deliveryDate) },
            quantityRemaining: { $gt: 0 },
          },
        },
        { $group: { _id: '$flowerId', total: { $sum: '$quantityRemaining' } } },
      ])
      .session(options.session ?? null);

    for (const row of rows) result.set(row._id.toHexString(), row.total);
    return result;
  }
}
