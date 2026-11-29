import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  addDays,
  type adjustStockLotRequestSchema,
  type createStockLotRequestSchema,
  ErrorCode,
  LOT_EXPIRING_SOON_DAYS,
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
import { User } from '../users/user.schema';
import { ReservationReleaseGate } from './reservation-release.gate';
import { type LeanStockLot, StockLot } from './stock-lot.schema';

const MAX_UPDATE_ATTEMPTS = 5;

/** Admin names by id (hex), for "recorded by". */
export type AdminNames = ReadonlyMap<string, string>;

export function toStockLotDto(
  lot: LeanStockLot,
  today = todayInBusinessTz(),
  names: AdminNames = new Map(),
): StockLotDto {
  const expiresAt = toBusinessDate(lot.expiresAt);
  const isExpired = expiresAt < today;
  const adjustments = lot.adjustments ?? [];
  const nameOf = (id: Types.ObjectId | null | undefined) =>
    id ? (names.get(id.toHexString()) ?? null) : null;
  return {
    id: lot._id.toHexString(),
    flowerId: lot.flowerId.toHexString(),
    quantityReceived: lot.quantityReceived,
    quantityRemaining: lot.quantityRemaining,
    receivedAt: lot.receivedAt.toISOString(),
    expiresAt,
    note: lot.note ?? null,
    createdBy: lot.createdBy ? lot.createdBy.toHexString() : null,
    createdByName: nameOf(lot.createdBy),
    isExpired,
    isExpiringSoon: !isExpired && expiresAt <= addDays(today, LOT_EXPIRING_SOON_DAYS),
    wastedQty: adjustments.reduce((sum, a) => sum + a.qty, 0),
    adjustments: adjustments.map((a) => ({
      qty: a.qty,
      reason: a.reason,
      at: a.at.toISOString(),
      by: a.by ? a.by.toHexString() : null,
      byName: nameOf(a.by),
    })),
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
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly flowers: FlowersService,
    private readonly gate: ReservationReleaseGate,
  ) {}

  /** Names of the admins who created or adjusted these lots. */
  private async names(lots: readonly LeanStockLot[]): Promise<AdminNames> {
    const ids = new Set<string>();
    for (const lot of lots) {
      if (lot.createdBy) ids.add(lot.createdBy.toHexString());
      for (const a of lot.adjustments ?? []) if (a.by) ids.add(a.by.toHexString());
    }
    if (ids.size === 0) return new Map();
    const rows = await this.users
      .find({ _id: { $in: [...ids].map((id) => new Types.ObjectId(id)) } }, { name: 1 })
      .lean<{ _id: Types.ObjectId; name: string }[]>();
    return new Map(rows.map((u) => [u._id.toHexString(), u.name]));
  }

  private async dto(lot: LeanStockLot): Promise<StockLotDto> {
    return toStockLotDto(lot, todayInBusinessTz(), await this.names([lot]));
  }

  /** Oldest first (FIFO order). Lots of soft-deleted flowers stay readable. */
  async list(flowerId: string): Promise<StockLotDto[]> {
    await this.flowers.assertExists(flowerId);
    await this.gate.beforeStockRead();
    const lots = await this.lots
      .find({ flowerId: new Types.ObjectId(flowerId) })
      .sort({ receivedAt: 1, _id: 1 })
      .lean<LeanStockLot[]>();
    const today = todayInBusinessTz();
    const names = await this.names(lots);
    return lots.map((lot) => toStockLotDto(lot, today, names));
  }

  async get(flowerId: string, lotId: string): Promise<StockLotDto> {
    return this.dto(await this.find(flowerId, lotId));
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
    return this.dto(doc.toObject<LeanStockLot>());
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
      if (updated) return this.dto(updated);
      // Someone sold from / edited the lot in between: re-read and re-check.
    }
    throw new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.LOT_QUANTITY_BELOW_USED,
      'The lot changed concurrently, please retry',
    );
  }

  /**
   * Writes stems off (wilted, broken): lowers quantityRemaining, never below zero (conditional
   * update, so a concurrent sale cannot be oversold), and records who and why. quantityReceived
   * stays what was delivered, so the lot can no longer be deleted.
   */
  async adjust(
    flowerId: string,
    lotId: string,
    input: z.output<typeof adjustStockLotRequestSchema>,
    adminId: string,
    now: Date = new Date(),
  ): Promise<StockLotDto> {
    const lot = await this.find(flowerId, lotId);
    const updated = await this.lots
      .findOneAndUpdate(
        { _id: lot._id, quantityRemaining: { $gte: input.qty } },
        {
          $inc: { quantityRemaining: -input.qty },
          $push: {
            adjustments: {
              qty: input.qty,
              reason: input.reason,
              at: now,
              by: new Types.ObjectId(adminId),
            },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<LeanStockLot>();
    if (!updated) {
      const current = await this.find(flowerId, lotId);
      throw new ApiException(
        HttpStatus.CONFLICT,
        ErrorCode.LOT_ADJUST_EXCEEDS_REMAINING,
        `Only ${current.quantityRemaining} stems are left in this lot`,
        { remaining: current.quantityRemaining },
      );
    }
    return this.dto(updated);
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
