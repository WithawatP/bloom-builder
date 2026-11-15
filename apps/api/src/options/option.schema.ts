import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { OPTION_TYPES, type OptionType } from '@bloom-builder/shared';
import type { HydratedDocument, Types } from 'mongoose';
import { LocalizedTextProp, LocalizedTextPropSchema } from '../common/localized-text.schema';

/** Wrapping paper or ribbon. Never out of stock (assumption A2) — toggled with isActive. */
@Schema({ collection: 'options', timestamps: true })
export class Option {
  @Prop({ type: String, required: true, enum: OPTION_TYPES })
  type: OptionType;

  @Prop({ type: LocalizedTextPropSchema, required: true })
  name: LocalizedTextProp;

  @Prop({ type: String, required: true })
  colorHex: string;

  /** Integer satang. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isSafeInteger })
  priceSatang: number;

  @Prop({ type: Boolean, required: true, default: true })
  isActive: boolean;

  @Prop({ type: Number, required: true, default: 0 })
  sortOrder: number;

  createdAt: Date;
  updatedAt: Date;
}

export type OptionDocument = HydratedDocument<Option>;
export type LeanOption = Option & { _id: Types.ObjectId };
export const OptionSchema = SchemaFactory.createForClass(Option);
OptionSchema.index({ type: 1, isActive: 1, sortOrder: 1 });
