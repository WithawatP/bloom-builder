import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/**
 * One signed-in device. The refresh token cookie carries the session id plus a one-time `jti`;
 * only the SHA-256 of the current jti is stored. Every refresh swaps in a new jti (rotation).
 * Presenting an old jti means the token was copied, so the whole session is revoked.
 */
@Schema({ collection: 'refreshSessions', timestamps: true })
export class RefreshSession {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true })
  tokenHash: string;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: String, default: null })
  userAgent: string | null;

  createdAt: Date;
  updatedAt: Date;
}

export type RefreshSessionDocument = HydratedDocument<RefreshSession>;
export const RefreshSessionSchema = SchemaFactory.createForClass(RefreshSession);
// MongoDB removes sessions once they expire.
RefreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
