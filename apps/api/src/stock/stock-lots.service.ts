import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type createStockLotRequestSchema,
  ErrorCode,
  startOfBusinessDay,
  type StockLot as StockLotDto,
  toBusinessDate,
  todayInBusinessTz,
  type updateStockLotRequestSchema,
} from '@bloom-builder/shared';
import { type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { notFound, validationError } from '../common/errors';
import { FlowersService } from '../flowers/flowers.service';
import { type LeanStockLot, StockLot } from './stock-lot.schema';

const MAX_UPDATE_ATTEMPTS = 5;

export function toStockLotDto(lot: LeanStockLot, today = todayInBusinessTz()): StockLotDto {
  const expiresAt = toBusinessDate(lot.expiresAt);
  return {
    id: lot._id.toHexString(),
    flowerId: lot.flowerId.toHexString(),
    quantityReceived: lot.quantityReceived,
    quantityRemaining: lot.quantityRemaining,
    receivedAt: lot.receivedAt.toISOString(),
    expiresAt,
    note: lot.note ?? null,
    createdBy: lot.createdBy ? lot.createdBy.toHexString() : null,
    isExpired: expiresAt < today,
    createdAt: lot.createdAt.toISOString(),
    updatedAt: lot.updatedAt.toISOString(),
  };
}

function assertExpiryAfterReceipt(receivedAt: Date, expiresAt: Date): void {
  if (expiresAt < startOfBusinessDay(toBusinessDate(receivedAt))) {
    throw validationError('expiresAt must be on or after the day the lot was received', [
      { path: 'expiresAt', message: 'expiresAt must be on or after the day the lot was received' },
    ]);
  }
}

/**
 * Admin CRUD for the lots of one flower. Stock deduction/restoration (FIFO allocation) is M4 and
 * does not live here.
 */
@Injectable()
export class StockLotsService {
  constructor(
    @InjectModel(StockLot.name) private readonly lots: Model<StockLot>,
    private readonly flowers: FlowersService,
  ) {}

  /** Oldest first (FIFO order). Lots of soft-deleted flowers stay readable. */
  async list(flowerId: string): Promise<StockLotDto[]> {
    await this.flowers.assertExists(flowerId);
    const lots = await this.lots
      .find({ flowerId: new Types.ObjectId(flowerId) })
      .sort({ receivedAt: 1, _id: 1 })
      .lean<LeanStockLot[]>();
    const today = todayInBusinessTz();
    return lots.map((lot) => toStockLotDto(lot, today));
  }

  async get(flowerId: string, lotId: string): Promise<StockLotDto> {
    return toStockLotDto(await this.find(flowerId, lotId));
  }

  async create(
    flowerId: string,
    input: z.output<typeof createStockLotRequestSchema>,
    adminId: string,
  ): Promise<StockLotDto> {
    await this.flowers.assertLive(flowerId);
    const receivedAt = input.receivedAt ? new Date(input.receivedAt) : new Date();
    const expiresAt = startOfBusinessDay(input.expiresAt);
    assertExpiryAfterReceipt(receivedAt, expiresAt);

    const doc = await this.lots.create({
      flowerId: new Types.ObjectId(flowerId),
      quantityReceived: input.quantityReceived,
      quantityRemaining: input.quantityReceived,
      receivedAt,
      expiresAt,
      note: input.note ?? null,
      createdBy: new Types.ObjectId(adminId),
    });
    return toStockLotDto(doc.toObject<LeanStockLot>());
  }

  /**
   * A new quantityReceived shifts quantityRemaining by the same delta, so stems that already left
   * the lot stay accounted for. Guarded by a conditional update so a concurrent sale can't push
   * quantityRemaining below zero.
   */
  async update(
    flowerId: string,
    lotId: string,
    patch: z.output<typeof updateStockLotRequestSchema>,
  ): Promise<StockLotDto> {
    await this.flowers.assertLive(flowerId);

    for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt++) {
      const current = await this.find(flowerId, lotId);
      const receivedAt = patch.receivedAt ? new Date(patch.receivedAt) : current.receivedAt;
      const expiresAt = patch.expiresAt ? startOfBusinessDay(patch.expiresAt) : current.expiresAt;
      assertExpiryAfterReceipt(receivedAt, expiresAt);

      const $set: Partial<StockLot> = { receivedAt, expiresAt };
      if (patch.note !== undefined) $set.note = patch.note === '' ? null : patch.note;

      const delta =
        patch.quantityReceived === undefined
          ? 0
          : patch.quantityReceived - current.quantityReceived;
      const used = current.quantityReceived - current.quantityRemaining;
      if (patch.quantityReceived !== undefined && patch.quantityReceived < used) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.LOT_QUANTITY_BELOW_USED,
          `${used} stems have already left this lot`,
          { used },
        );
      }

      const updated = await this.lots
        .findOneAndUpdate(
          {
            _id: current._id,
            quantityReceived: current.quantityReceived,
            ...(delta < 0 ? { quantityRemaining: { $gte: -delta } } : {}),
          },
          {
            $set,
            ...(delta !== 0 ? { $inc: { quantityReceived: delta, quantityRemaining: delta } } : {}),
          },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<LeanStockLot>();
      if (updated) return toStockLotDto(updated);
      // Someone sold from / edited the lot in between: re-read and re-check.
    }
    throw new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.LOT_QUANTITY_BELOW_USED,
      'The lot changed concurrently, please retry',
    );
  }

  /** Only lots nothing has been taken from can be deleted (orders keep lotAllocations). */
  async remove(flowerId: string, lotId: string): Promise<void> {
    const lot = await this.find(flowerId, lotId);
    const result = await this.lots.deleteOne({
      _id: lot._id,
      $expr: { $eq: ['$quantityRemaining', '$quantityReceived'] },
    });
    if (result.deletedCount === 0) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        ErrorCode.LOT_IN_USE,
        'Stems from this lot have already been sold',
      );
    }
  }

  private async find(flowerId: string, lotId: string): Promise<LeanStockLot> {
    const lot = await this.lots
      .findOne({ _id: new Types.ObjectId(lotId), flowerId: new Types.ObjectId(flowerId) })
      .lean<LeanStockLot>();
    if (!lot) throw notFound('Stock lot');
    return lot;
  }
}
