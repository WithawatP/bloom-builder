import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import {
  LocalizedTextProp,
  LocalizedTextPropSchema,
  OptionalLocalizedTextProp,
  OptionalLocalizedTextPropSchema,
} from '../common/localized-text.schema';

@Schema({ collection: 'flowers', timestamps: true })
export class Flower {
  /** Unique across all flowers, soft-deleted ones included. */
  @Prop({ type: String, required: true, unique: true })
  slug: string;

  @Prop({ type: LocalizedTextPropSchema, required: true })
  name: LocalizedTextProp;

  @Prop({ type: OptionalLocalizedTextPropSchema, default: () => ({ th: '', en: '' }) })
  description: OptionalLocalizedTextProp;

  /** Integer satang. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isSafeInteger })
  pricePerStemSatang: number;

  @Prop({ type: String, required: true })
  colorHex: string;

  /** e.g. `rose_red` → /models/flower_rose_red.glb */
  @Prop({ type: String, required: true })
  modelKey: string;

  @Prop({ type: String, default: null })
  thumbnailUrl: string | null;

  @Prop({ type: Boolean, required: true, default: true })
  isActive: boolean;

  /** Soft delete (CLAUDE.md conventions). */
  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type FlowerDocument = HydratedDocument<Flower>;
export type LeanFlower = Flower & { _id: Types.ObjectId };
export const FlowerSchema = SchemaFactory.createForClass(Flower);
FlowerSchema.index({ isActive: 1, deletedAt: 1 });
