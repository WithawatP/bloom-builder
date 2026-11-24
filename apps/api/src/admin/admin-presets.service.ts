import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  ADMIN_PAGE_SIZE,
  type AdminPreset,
  type adminPresetListQuerySchema,
  type AdminPresetPage,
} from '@bloom-builder/shared';
import { type QueryFilter, type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { notFound, searchRegex } from '../common/errors';
import { Flower, type LeanFlower } from '../flowers/flower.schema';
import { type LeanOption, Option } from '../options/option.schema';
import { type LeanPreset, Preset } from '../presets/preset.schema';
import { PresetsService } from '../presets/presets.service';
import { User } from '../users/user.schema';
import { UNKNOWN_PERSON } from './admin-order.mapper';

type ListQuery = z.output<typeof adminPresetListQuerySchema>;

/**
 * Every customer's presets (docs/SPEC.md §8 /admin/presets), with the same availability and
 * today's price the customer sees, plus names and colours for the table. Admins rename or delete;
 * the bouquet itself stays the customer's.
 */
@Injectable()
export class AdminPresetsService {
  constructor(
    @InjectModel(Preset.name) private readonly presets: Model<Preset>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Flower.name) private readonly flowers: Model<Flower>,
    @InjectModel(Option.name) private readonly options: Model<Option>,
    private readonly presetService: PresetsService,
  ) {}

  async list(query: ListQuery): Promise<AdminPresetPage> {
    const filter: QueryFilter<Preset> = {};
    if (query.customerId) filter.userId = new Types.ObjectId(query.customerId);
    if (query.q) {
      const re = searchRegex(query.q);
      const owners = await this.users
        .find({ $or: [{ name: re }, { email: re }] }, { _id: 1 })
        .lean();
      filter.$or = [{ name: re }, { userId: { $in: owners.map((u) => u._id) } }];
    }
    const [rows, total] = await Promise.all([
      this.presets
        .find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip((query.page - 1) * ADMIN_PAGE_SIZE)
        .limit(ADMIN_PAGE_SIZE)
        .lean<LeanPreset[]>(),
      this.presets.countDocuments(filter),
    ]);
    return {
      items: await this.describe(rows),
      total,
      page: query.page,
      pageSize: ADMIN_PAGE_SIZE,
    };
  }

  async rename(id: string, name: string): Promise<AdminPreset> {
    const row = await this.presets
      .findByIdAndUpdate(id, { $set: { name } }, { returnDocument: 'after' })
      .lean<LeanPreset>();
    if (!row) throw notFound('Preset');
    return (await this.describe([row]))[0]!;
  }

  async remove(id: string): Promise<void> {
    const res = await this.presets.deleteOne({ _id: new Types.ObjectId(id) });
    if (res.deletedCount === 0) throw notFound('Preset');
  }

  private async describe(rows: readonly LeanPreset[]): Promise<AdminPreset[]> {
    if (rows.length === 0) return [];
    const [dtos, owners, flowerRows, optionRows] = await Promise.all([
      this.presetService.toDtos(rows),
      this.users
        .find({ _id: { $in: rows.map((r) => r.userId) } }, { name: 1, email: 1 })
        .lean<{ _id: Types.ObjectId; name: string; email: string }[]>(),
      this.flowers
        .find({ _id: { $in: rows.flatMap((r) => r.stems.map((s) => s.flowerId)) } })
        .lean<LeanFlower[]>(),
      this.options
        .find({ _id: { $in: rows.flatMap((r) => [r.paperId, r.ribbonId]) } })
        .lean<LeanOption[]>(),
    ]);
    const ownerOf = new Map(owners.map((u) => [u._id.toHexString(), u]));
    const flowerOf = new Map(flowerRows.map((f) => [f._id.toHexString(), f]));
    const optionOf = new Map(optionRows.map((o) => [o._id.toHexString(), o]));
    const named = (o: { name: { th: string; en: string }; colorHex: string } | undefined) => ({
      name: o ? { th: o.name.th, en: o.name.en } : null,
      colorHex: o?.colorHex ?? null,
    });
    return rows.map((row, i) => {
      const owner = ownerOf.get(row.userId.toHexString());
      return {
        ...dtos[i]!,
        owner: owner
          ? { id: owner._id.toHexString(), name: owner.name, email: owner.email }
          : UNKNOWN_PERSON(row.userId),
        stemDetails: row.stems.map((s) => {
          const flower = flowerOf.get(s.flowerId.toHexString());
          return {
            flowerId: s.flowerId.toHexString(),
            slot: s.slot,
            modelKey: flower?.modelKey ?? null,
            ...named(flower),
          };
        }),
        paper: named(optionOf.get(row.paperId.toHexString())),
        ribbon: named(optionOf.get(row.ribbonId.toHexString())),
      };
    });
  }
}
