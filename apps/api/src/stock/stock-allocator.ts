import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type IsoDate, startOfBusinessDay } from '@bloom-builder/shared';
import { type ClientSession, type Model, Types } from 'mongoose';
import { type LeanStockLot, StockLot } from './stock-lot.schema';

/** Stems taken from one lot for one order — stored on the order to give them back (rule 3). */
export interface LotAllocation {
  lotId: Types.ObjectId;
  flowerId: Types.ObjectId;
  qty: number;
}

export interface FlowerShortage {
  flowerId: string;
  needed: number;
  /** Stems fresh on the delivery date right now. */
  available: number;
}

/** Not enough fresh stems; nothing was taken. */
export class StockShortageError extends Error {
  constructor(readonly shortages: readonly FlowerShortage[]) {
    super(`Not enough stock for ${shortages.map((s) => s.flowerId).join(', ')}`);
    this.name = 'StockShortageError';
  }
}

/**
 * FIFO stock allocation by lot (docs/SPEC.md §3, CLAUDE.md rule 3). Both methods must run inside a
 * MongoDB transaction (`session`): a concurrent checkout touching the same lot makes one of the two
 * transactions hit a write conflict and retry, so the last stem is sold once.
 */
@Injectable()
export class StockAllocator {
  constructor(@InjectModel(StockLot.name) private readonly lots: Model<StockLot>) {}

  /**
   * Takes `needs` (flower id → stems) from the lots still fresh on `deliveryDate`
   * (expiresAt ≥ that day), oldest `receivedAt` first. Every flower is checked before anything is
   * changed; if one is short, throws StockShortageError listing all short flowers.
   */
  async allocate(
    needs: ReadonlyMap<string, number>,
    deliveryDate: IsoDate,
    session: ClientSession,
  ): Promise<LotAllocation[]> {
    const freshFrom = startOfBusinessDay(deliveryDate);
    const plan: LotAllocation[] = [];
    const shortages: FlowerShortage[] = [];

    // Sorted ids: concurrent orders touch lots in the same order.
    for (const flowerId of [...needs.keys()].sort()) {
      const needed = needs.get(flowerId)!;
      if (!Number.isSafeInteger(needed) || needed < 1) {
        throw new RangeError(`Invalid quantity ${needed} for flower ${flowerId}`);
      }
      const lots = await this.lots
        .find({
          flowerId: new Types.ObjectId(flowerId),
          expiresAt: { $gte: freshFrom },
          quantityRemaining: { $gt: 0 },
        })
        .sort({ receivedAt: 1, _id: 1 })
        .session(session)
        .lean<LeanStockLot[]>();
      const available = lots.reduce((sum, lot) => sum + lot.quantityRemaining, 0);
      if (available < needed) {
        shortages.push({ flowerId, needed, available });
        continue;
      }
      let left = needed;
      for (const lot of lots) {
        if (left === 0) break;
        const qty = Math.min(left, lot.quantityRemaining);
        plan.push({ lotId: lot._id, flowerId: lot.flowerId, qty });
        left -= qty;
      }
    }
    if (shortages.length > 0) throw new StockShortageError(shortages);

    for (const { lotId, qty } of plan) {
      const res = await this.lots.updateOne(
        { _id: lotId, quantityRemaining: { $gte: qty } },
        { $inc: { quantityRemaining: -qty } },
        { session },
      );
      // Cannot happen under snapshot isolation (a concurrent write is a write conflict instead);
      // fail loudly rather than oversell.
      if (res.modifiedCount !== 1) {
        throw new Error(`Lot ${lotId.toHexString()} changed mid-allocation`);
      }
    }
    return plan;
  }

  /** Gives the stems back to the lots they came from. */
  async restore(allocations: readonly LotAllocation[], session: ClientSession): Promise<void> {
    for (const { lotId, qty } of allocations) {
      await this.lots.updateOne({ _id: lotId }, { $inc: { quantityRemaining: qty } }, { session });
    }
  }
}
