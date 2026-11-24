import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type createOptionRequestSchema,
  ErrorCode,
  type Option as OptionDto,
  type OptionType,
  type reorderOptionsRequestSchema,
  type updateOptionRequestSchema,
} from '@bloom-builder/shared';
import { type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { notFound } from '../common/errors';
import { type LeanOption, Option } from './option.schema';

export function toOptionDto(option: LeanOption): OptionDto {
  return {
    id: option._id.toHexString(),
    type: option.type,
    name: { th: option.name.th, en: option.name.en },
    colorHex: option.colorHex,
    priceSatang: option.priceSatang,
    isActive: option.isActive,
    sortOrder: option.sortOrder,
    createdAt: option.createdAt.toISOString(),
    updatedAt: option.updatedAt.toISOString(),
  };
}

@Injectable()
export class OptionsService {
  constructor(@InjectModel(Option.name) private readonly options: Model<Option>) {}

  async list(type?: OptionType): Promise<OptionDto[]> {
    const options = await this.options
      .find(type ? { type } : {})
      .sort({ type: 1, sortOrder: 1, _id: 1 })
      .lean<LeanOption[]>();
    return options.map(toOptionDto);
  }

  async get(id: string): Promise<OptionDto> {
    const option = await this.options.findById(id).lean<LeanOption>();
    if (!option) throw notFound('Option');
    return toOptionDto(option);
  }

  async create(input: z.output<typeof createOptionRequestSchema>): Promise<OptionDto> {
    const doc = await this.options.create({
      ...input,
      isActive: input.isActive ?? true,
      sortOrder: input.sortOrder ?? 0,
    });
    return toOptionDto(doc.toObject<LeanOption>());
  }

  async update(id: string, patch: z.output<typeof updateOptionRequestSchema>): Promise<OptionDto> {
    const option = await this.options
      .findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after', runValidators: true })
      .lean<LeanOption>();
    if (!option) throw notFound('Option');
    return toOptionDto(option);
  }

  /**
   * New order for every option of one type: `ids` must be exactly those options (each once), and
   * each gets sortOrder = its index. The builder and catalog list options by sortOrder.
   */
  async reorder(input: z.output<typeof reorderOptionsRequestSchema>): Promise<OptionDto[]> {
    const current = await this.options.find({ type: input.type }, { _id: 1 }).lean();
    const known = new Set(current.map((o) => o._id.toHexString()));
    const given = new Set(input.ids);
    if (
      given.size !== input.ids.length ||
      given.size !== known.size ||
      input.ids.some((id) => !known.has(id))
    ) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.OPTION_REORDER_MISMATCH,
        `ids must list every ${input.type} option exactly once`,
      );
    }
    await this.options.bulkWrite(
      input.ids.map((id, index) => ({
        updateOne: {
          filter: { _id: new Types.ObjectId(id) },
          update: { $set: { sortOrder: index } },
        },
      })),
    );
    return this.list(input.type);
  }

  /**
   * Hard delete — options have no soft delete in the spec. Presets (M3) that point at a deleted
   * option must treat it as unavailable; orders keep their own snapshot.
   */
  async remove(id: string): Promise<void> {
    const result = await this.options.deleteOne({ _id: id });
    if (result.deletedCount === 0) throw notFound('Option');
  }
}
