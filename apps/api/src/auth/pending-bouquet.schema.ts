import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ _id: false })
export class PendingStemMongo {
  @Prop({ type: Types.ObjectId, required: true })
  flowerId: Types.ObjectId;

  @Prop({ type: Number, required: true })
  slot: number;
}
const PendingStemSchema = SchemaFactory.createForClass(PendingStemMongo);

/** `pendingBouquetSchema` (shared) as stored on a verify-email token. */
@Schema({ _id: false })
export class PendingBouquetMongo {
  @Prop({ type: [PendingStemSchema], default: [] })
  stems: PendingStemMongo[];

  @Prop({ type: Types.ObjectId, default: null })
  paperId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  ribbonId: Types.ObjectId | null;
}
export const PendingBouquetMongoSchema = SchemaFactory.createForClass(PendingBouquetMongo);
