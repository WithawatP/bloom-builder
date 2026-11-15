import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type createDeliveryZoneRequestSchema,
  DELIVERY_PROVINCES,
  type DeliveryZone as DeliveryZoneDto,
  ErrorCode,
  type updateDeliveryZoneRequestSchema,
} from '@bloom-builder/shared';
import type { Model } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { isDuplicateKeyError, notFound } from '../common/errors';
import { DeliveryZone, type LeanDeliveryZone } from './delivery-zone.schema';

export function toDeliveryZoneDto(zone: LeanDeliveryZone): DeliveryZoneDto {
  return {
    id: zone._id.toHexString(),
    province: zone.province,
    feeSatang: zone.feeSatang,
    isActive: zone.isActive,
    createdAt: zone.createdAt.toISOString(),
    updatedAt: zone.updatedAt.toISOString(),
  };
}

/** In DELIVERY_PROVINCES order. */
export function byProvinceOrder(a: { province: string }, b: { province: string }): number {
  const order = DELIVERY_PROVINCES as readonly string[];
  return order.indexOf(a.province) - order.indexOf(b.province);
}

@Injectable()
export class DeliveryZonesService {
  constructor(@InjectModel(DeliveryZone.name) private readonly zones: Model<DeliveryZone>) {}

  async list(): Promise<DeliveryZoneDto[]> {
    const zones = await this.zones.find().lean<LeanDeliveryZone[]>();
    return zones.sort(byProvinceOrder).map(toDeliveryZoneDto);
  }

  async get(id: string): Promise<DeliveryZoneDto> {
    const zone = await this.zones.findById(id).lean<LeanDeliveryZone>();
    if (!zone) throw notFound('Delivery zone');
    return toDeliveryZoneDto(zone);
  }

  async create(input: z.output<typeof createDeliveryZoneRequestSchema>): Promise<DeliveryZoneDto> {
    try {
      const doc = await this.zones.create({ ...input, isActive: input.isActive ?? true });
      return toDeliveryZoneDto(doc.toObject<LeanDeliveryZone>());
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.DELIVERY_ZONE_EXISTS,
          `A delivery zone for ${input.province} already exists`,
        );
      }
      throw err;
    }
  }

  async update(
    id: string,
    patch: z.output<typeof updateDeliveryZoneRequestSchema>,
  ): Promise<DeliveryZoneDto> {
    const zone = await this.zones
      .findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after', runValidators: true })
      .lean<LeanDeliveryZone>();
    if (!zone) throw notFound('Delivery zone');
    return toDeliveryZoneDto(zone);
  }

  async remove(id: string): Promise<void> {
    const result = await this.zones.deleteOne({ _id: id });
    if (result.deletedCount === 0) throw notFound('Delivery zone');
  }
}
