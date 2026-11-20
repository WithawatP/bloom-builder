import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { SlotIndex } from '@bloom-builder/shared';
import { type HydratedDocument, Types } from 'mongoose';

/** One stem of a saved bouquet: a flower in a slot of the large bouquet (docs/SPEC.md §6). */
@Schema({ _id: false })
export class PresetStemEntry {
  @Prop({ type: Types.ObjectId, required: true })
  flowerId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0, max: 5 })
  slot: SlotIndex;
}
export const PresetStemEntrySchema = SchemaFactory.createForClass(PresetStemEntry);

/** A customer's saved bouquet (docs/SPEC.md §2 `presets`). Reserves no stock. */
@Schema({ collection: 'presets', timestamps: true })
export class Preset {
  @Prop({ type: Types.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: [PresetStemEntrySchema], required: true })
  stems: PresetStemEntry[];

  @Prop({ type: Types.ObjectId, required: true })
  paperId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  ribbonId: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export type PresetDocument = HydratedDocument<Preset>;
export type LeanPreset = Preset & { _id: Types.ObjectId };
export const PresetSchema = SchemaFactory.createForClass(Preset);
PresetSchema.index({ userId: 1, updatedAt: -1 });
