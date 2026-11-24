import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import { PendingBouquetMongo, PendingBouquetMongoSchema } from './pending-bouquet.schema';

export const EMAIL_TOKEN_PURPOSES = ['verify_email', 'reset_password'] as const;
export type EmailTokenPurpose = (typeof EMAIL_TOKEN_PURPOSES)[number];

/**
 * A one-time email link (M5.2): confirm the address (24 h) or reset the password (1 h). Only the
 * SHA-256 of the token is stored. Kept for a week after it expires (`purgeAt`, TTL index) so a late
 * click can still be told "expired" or "already used" rather than "unknown".
 */
@Schema({ collection: 'emailTokens', timestamps: { createdAt: true, updatedAt: false } })
export class EmailToken {
  @Prop({ type: String, required: true, enum: EMAIL_TOKEN_PURPOSES })
  purpose: EmailTokenPurpose;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  tokenHash: string;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  usedAt: Date | null;

  @Prop({ type: Date, required: true })
  purgeAt: Date;

  /** verify_email: where the sign-up wanted to carry on (`/builder?resume=order`). */
  @Prop({ type: String, default: null })
  next: string | null;

  /** verify_email: the guest's bouquet, handed back to the browser that opens the link. */
  @Prop({ type: PendingBouquetMongoSchema, default: null })
  bouquet: PendingBouquetMongo | null;

  createdAt: Date;
}

export type EmailTokenDocument = HydratedDocument<EmailToken>;
export const EmailTokenSchema = SchemaFactory.createForClass(EmailToken);
EmailTokenSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
