import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type createFlowerRequestSchema,
  ErrorCode,
  type Flower as FlowerDto,
  type updateFlowerRequestSchema,
} from '@bloom-builder/shared';
import { type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { isDuplicateKeyError, notFound } from '../common/errors';
import { Flower, type LeanFlower } from './flower.schema';

export function toFlowerDto(flower: LeanFlower): FlowerDto {
  return {
    id: flower._id.toHexString(),
    slug: flower.slug,
    name: { th: flower.name.th, en: flower.name.en },
    description: { th: flower.description?.th ?? '', en: flower.description?.en ?? '' },
    pricePerStemSatang: flower.pricePerStemSatang,
    colorHex: flower.colorHex,
    modelKey: flower.modelKey,
    thumbnailUrl: flower.thumbnailUrl ?? null,
    isActive: flower.isActive,
    deletedAt: flower.deletedAt ? flower.deletedAt.toISOString() : null,
    createdAt: flower.createdAt.toISOString(),
    updatedAt: flower.updatedAt.toISOString(),
  };
}

function slugTaken(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    ErrorCode.FLOWER_SLUG_TAKEN,
    'Slug is already in use',
  );
}

@Injectable()
export class FlowersService {
  constructor(@InjectModel(Flower.name) private readonly flowers: Model<Flower>) {}

  async list(includeDeleted: boolean): Promise<FlowerDto[]> {
    const filter = includeDeleted ? {} : { deletedAt: null };
    const flowers = await this.flowers
      .find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .lean<LeanFlower[]>();
    return flowers.map(toFlowerDto);
  }

  /** Any flower, soft-deleted ones included (admin view). */
  async get(id: string): Promise<FlowerDto> {
    const flower = await this.flowers.findById(id).lean<LeanFlower>();
    if (!flower) throw notFound('Flower');
    return toFlowerDto(flower);
  }

  /** Throws NOT_FOUND unless the flower exists and is not soft-deleted. */
  async assertLive(id: string): Promise<void> {
    const found = await this.flowers.exists({ _id: new Types.ObjectId(id), deletedAt: null });
    if (!found) throw notFound('Flower');
  }

  /** Throws NOT_FOUND unless the flower exists (soft-deleted allowed). */
  async assertExists(id: string): Promise<void> {
    const found = await this.flowers.exists({ _id: new Types.ObjectId(id) });
    if (!found) throw notFound('Flower');
  }

  async create(input: z.output<typeof createFlowerRequestSchema>): Promise<FlowerDto> {
    try {
      const doc = await this.flowers.create({
        ...input,
        description: input.description ?? { th: '', en: '' },
        thumbnailUrl: input.thumbnailUrl ?? null,
        isActive: input.isActive ?? true,
      });
      return toFlowerDto(doc.toObject<LeanFlower>());
    } catch (err) {
      if (isDuplicateKeyError(err)) throw slugTaken();
      throw err;
    }
  }

  /** Soft-deleted flowers are read-only. */
  async update(id: string, patch: z.output<typeof updateFlowerRequestSchema>): Promise<FlowerDto> {
    try {
      const flower = await this.flowers
        .findOneAndUpdate(
          { _id: new Types.ObjectId(id), deletedAt: null },
          { $set: patch },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<LeanFlower>();
      if (!flower) throw notFound('Flower');
      return toFlowerDto(flower);
    } catch (err) {
      if (isDuplicateKeyError(err)) throw slugTaken();
      throw err;
    }
  }

  /** Soft delete: hidden from the catalog, kept for orders/presets that reference it. */
  async softDelete(id: string): Promise<void> {
    const result = await this.flowers.updateOne(
      { _id: new Types.ObjectId(id), deletedAt: null },
      { $set: { deletedAt: new Date() } },
    );
    if (result.matchedCount === 0) throw notFound('Flower');
  }
}
