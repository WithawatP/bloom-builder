import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  catalogStockDate,
  type createPresetRequestSchema,
  ErrorCode,
  MAX_PRESETS_PER_USER,
  type Preset as PresetDto,
  type OptionType,
  type updatePresetRequestSchema,
  type ValidationIssue,
} from '@bloom-builder/shared';
import { type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { notFound } from '../common/errors';
import { Flower, type LeanFlower } from '../flowers/flower.schema';
import { type LeanOption, Option } from '../options/option.schema';
import { SellableStockService } from '../stock/sellable-stock.service';
import { type FlowerFacts, type OptionFacts, presetAvailability } from './preset-availability';
import { type LeanPreset, Preset } from './preset.schema';

type CreateInput = z.output<typeof createPresetRequestSchema>;
type UpdateInput = z.output<typeof updatePresetRequestSchema>;

/**
 * Saved bouquets of a customer (docs/SPEC.md §2, §9 /me/presets). Every query is scoped to the
 * signed-in user: another user's preset is simply "not found". Presets reserve no stock; reads
 * report their state against today's catalog (preset-availability.ts).
 */
@Injectable()
export class PresetsService {
  constructor(
    @InjectModel(Preset.name) private readonly presets: Model<Preset>,
    @InjectModel(Flower.name) private readonly flowers: Model<Flower>,
    @InjectModel(Option.name) private readonly options: Model<Option>,
    private readonly stock: SellableStockService,
  ) {}

  async list(userId: string): Promise<PresetDto[]> {
    const rows = await this.presets
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ updatedAt: -1, _id: -1 })
      .lean<LeanPreset[]>();
    return this.toDtos(rows);
  }

  async get(userId: string, id: string): Promise<PresetDto> {
    return (await this.toDtos([await this.load(userId, id)]))[0]!;
  }

  async create(userId: string, input: CreateInput): Promise<PresetDto> {
    const owner = new Types.ObjectId(userId);
    if ((await this.presets.countDocuments({ userId: owner })) >= MAX_PRESETS_PER_USER) {
      throw this.limit();
    }
    await this.assertOnSale(input);
    const created = await this.presets.create({
      userId: owner,
      name: input.name,
      stems: input.stems.map((s) => ({ flowerId: new Types.ObjectId(s.flowerId), slot: s.slot })),
      paperId: new Types.ObjectId(input.paperId),
      ribbonId: new Types.ObjectId(input.ribbonId),
    });
    // Two saves at once could both pass the count: the later one backs out.
    if ((await this.presets.countDocuments({ userId: owner })) > MAX_PRESETS_PER_USER) {
      await this.presets.deleteOne({ _id: created._id });
      throw this.limit();
    }
    return this.get(userId, created._id.toHexString());
  }

  async update(userId: string, id: string, patch: UpdateInput): Promise<PresetDto> {
    const current = await this.load(userId, id);
    await this.assertOnSale({
      stems: patch.stems,
      paperId: patch.paperId === current.paperId.toHexString() ? undefined : patch.paperId,
      ribbonId: patch.ribbonId === current.ribbonId.toHexString() ? undefined : patch.ribbonId,
    });
    const set: Record<string, unknown> = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.stems !== undefined) {
      set.stems = patch.stems.map((s) => ({
        flowerId: new Types.ObjectId(s.flowerId),
        slot: s.slot,
      }));
    }
    if (patch.paperId !== undefined) set.paperId = new Types.ObjectId(patch.paperId);
    if (patch.ribbonId !== undefined) set.ribbonId = new Types.ObjectId(patch.ribbonId);
    await this.presets.updateOne({ _id: current._id, userId: current.userId }, { $set: set });
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const res = await this.presets.deleteOne({
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw notFound('Preset');
  }

  private limit(): ApiException {
    return new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.PRESET_LIMIT,
      `You can save at most ${MAX_PRESETS_PER_USER} presets`,
    );
  }

  private async load(userId: string, id: string): Promise<LeanPreset> {
    const row = await this.presets
      .findOne({ _id: new Types.ObjectId(id), userId: new Types.ObjectId(userId) })
      .lean<LeanPreset>();
    if (!row) throw notFound('Preset');
    return row;
  }

  /**
   * Every flower, paper and ribbon being saved must exist and be on sale (a sold-out flower is
   * fine: presets do not reserve stock). Unchanged ids of an update are not re-checked, so a
   * preset whose ribbon was discontinued can still be renamed.
   */
  private async assertOnSale(input: {
    stems?: readonly { flowerId: string }[];
    paperId?: string;
    ribbonId?: string;
  }): Promise<void> {
    const issues: ValidationIssue[] = [];
    const flowerIds = [...new Set((input.stems ?? []).map((s) => s.flowerId))];
    if (flowerIds.length) {
      const sold = await this.flowers
        .find(
          {
            _id: { $in: flowerIds.map((f) => new Types.ObjectId(f)) },
            isActive: true,
            deletedAt: null,
          },
          { _id: 1 },
        )
        .lean();
      const ok = new Set(sold.map((f) => f._id.toHexString()));
      input.stems!.forEach((stem, i) => {
        if (!ok.has(stem.flowerId)) {
          issues.push({
            path: `stems.${i}.flowerId`,
            message: 'Flower not on sale',
            code: ErrorCode.PRESET_UNKNOWN_ITEM,
          });
        }
      });
    }
    for (const [field, type] of [
      ['paperId', 'paper'],
      ['ribbonId', 'ribbon'],
    ] as const satisfies readonly (readonly ['paperId' | 'ribbonId', OptionType])[]) {
      const optionId = input[field];
      if (optionId === undefined) continue;
      const found = await this.options.exists({
        _id: new Types.ObjectId(optionId),
        type,
        isActive: true,
      });
      if (!found) {
        issues.push({
          path: field,
          message: `No ${type} on sale with this id`,
          code: ErrorCode.PRESET_UNKNOWN_ITEM,
        });
      }
    }
    if (issues.length) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.PRESET_UNKNOWN_ITEM,
        issues[0]!.message,
        issues,
      );
    }
  }

  /** Presets with their availability, one batch of catalog and stock queries for all of them. */
  private async toDtos(rows: readonly LeanPreset[]): Promise<PresetDto[]> {
    if (rows.length === 0) return [];
    const flowerIds = [
      ...new Set(rows.flatMap((p) => p.stems.map((s) => s.flowerId.toHexString()))),
    ];
    const optionIds = [
      ...new Set(rows.flatMap((p) => [p.paperId.toHexString(), p.ribbonId.toHexString()])),
    ];
    const [flowerRows, optionRows, defaults] = await Promise.all([
      this.flowers
        .find({ _id: { $in: flowerIds.map((f) => new Types.ObjectId(f)) } })
        .lean<LeanFlower[]>(),
      this.options
        .find({ _id: { $in: optionIds.map((o) => new Types.ObjectId(o)) } })
        .lean<LeanOption[]>(),
      Promise.all(
        (['paper', 'ribbon'] as const).map((type) =>
          this.options
            .findOne({ type, isActive: true })
            .sort({ sortOrder: 1, _id: 1 })
            .lean<LeanOption>(),
        ),
      ),
    ]);
    const onSale = flowerRows.filter((f) => f.isActive && !f.deletedAt);
    const stock = await this.stock.forFlowers(
      onSale.map((f) => f._id),
      catalogStockDate(),
    );
    const flowers = new Map<string, FlowerFacts>(
      flowerRows.map((f) => {
        const id = f._id.toHexString();
        const sold = f.isActive && !f.deletedAt;
        return [
          id,
          {
            name: { th: f.name.th, en: f.name.en },
            pricePerStemSatang: f.pricePerStemSatang,
            sold,
            sellableStock: sold ? (stock.get(id) ?? 0) : 0,
          },
        ];
      }),
    );
    const optionFacts = (o: LeanOption, type?: OptionType): OptionFacts => ({
      name: { th: o.name.th, en: o.name.en },
      priceSatang: o.priceSatang,
      sold: o.isActive && (type === undefined || o.type === type),
    });
    const [defaultPaper, defaultRibbon] = defaults.map((o) => (o ? optionFacts(o) : null));

    return rows.map((p) => {
      const paperId = p.paperId.toHexString();
      const ribbonId = p.ribbonId.toHexString();
      const options = new Map<string, OptionFacts>();
      for (const o of optionRows) {
        const id = o._id.toHexString();
        if (id === paperId) options.set(id, optionFacts(o, 'paper'));
        if (id === ribbonId) options.set(id, optionFacts(o, 'ribbon'));
      }
      const stems = p.stems.map((s) => ({ flowerId: s.flowerId.toHexString(), slot: s.slot }));
      return {
        id: p._id.toHexString(),
        name: p.name,
        stems,
        paperId,
        ribbonId,
        availability: presetAvailability({
          stems,
          paperId,
          ribbonId,
          flowers,
          options,
          defaultPaper: defaultPaper ?? null,
          defaultRibbon: defaultRibbon ?? null,
        }),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      };
    });
  }
}
