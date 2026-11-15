import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/**
 * A delivery of stems of one flower (docs/SPEC.md §2 `stockLots`, §3 FIFO).
 * `expiresAt` is stored as the start (00:00 +07:00) of the last Bangkok calendar day the stems are
 * still deliverable, so "sellable on delivery date D" is `expiresAt >= startOfBusinessDay(D)`.
 */
@Schema({ collection: 'stockLots', timestamps: true })
export class StockLot {
  @Prop({ type: Types.ObjectId, required: true })
  flowerId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1, validate: Number.isSafeInteger })
  quantityReceived: number;

  /** Only ever changed with conditional updates (`quantityRemaining: { $gte: n }`). */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isSafeInteger })
  quantityRemaining: number;

  /** Orders lots for FIFO (oldest first). */
  @Prop({ type: Date, required: true })
  receivedAt: Date;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: String, default: null })
  note: string | null;

  /** Admin who created the lot; null for seeded lots. */
  @Prop({ type: Types.ObjectId, default: null })
  createdBy: Types.ObjectId | null;

  createdAt: Date;
  updatedAt: Date;
}

export type StockLotDocument = HydratedDocument<StockLot>;
export type LeanStockLot = StockLot & { _id: Types.ObjectId };
export const StockLotSchema = SchemaFactory.createForClass(StockLot);
StockLotSchema.index({ flowerId: 1, receivedAt: 1 });
StockLotSchema.index({ expiresAt: 1 });
