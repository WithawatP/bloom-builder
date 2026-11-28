import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { DELIVERY_PROVINCES, type DeliveryProvince } from '@bloom-builder/shared';
import type { Types } from 'mongoose';

@Schema({ collection: 'deliveryZones', timestamps: true })
export class DeliveryZone {
  @Prop({ type: String, required: true, enum: DELIVERY_PROVINCES, unique: true })
  province: DeliveryProvince;

  /** Integer satang. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isSafeInteger })
  feeSatang: number;

  @Prop({ type: Boolean, required: true, default: true })
  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type LeanDeliveryZone = DeliveryZone & { _id: Types.ObjectId };
export const DeliveryZoneSchema = SchemaFactory.createForClass(DeliveryZone);
