import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type {
  createOptionRequestSchema,
  Option as OptionDto,
  OptionType,
  updateOptionRequestSchema,
} from '@bloom-builder/shared';
import type { Model } from 'mongoose';
import type { z } from 'zod';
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
   * Hard delete — options have no soft delete in the spec. Presets (M3) that point at a deleted
   * option must treat it as unavailable; orders keep their own snapshot.
   */
  async remove(id: string): Promise<void> {
    const result = await this.options.deleteOne({ _id: id });
    if (result.deletedCount === 0) throw notFound('Option');
  }
}
