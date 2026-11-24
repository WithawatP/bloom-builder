import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { LOCALES, type Locale } from '@bloom-builder/shared';
import { type HydratedDocument, Types } from 'mongoose';

/**
 * A back-office invitation (M5.2): valid ADMIN_INVITE_TTL_DAYS, once. Only the token's SHA-256 is
 * stored; "send again" swaps in a new token and expiry. Kept after acceptance or cancellation as a
 * record (the team page lists only open ones).
 */
@Schema({ collection: 'adminInvites', timestamps: true })
export class AdminInvite {
  @Prop({ type: String, required: true, lowercase: true, trim: true, index: true })
  email: string;

  @Prop({ type: String, required: true, unique: true })
  tokenHash: string;

  @Prop({ type: String, required: true, enum: LOCALES })
  locale: Locale;

  @Prop({ type: Types.ObjectId, required: true })
  invitedBy: Types.ObjectId;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  acceptedAt: Date | null;

  @Prop({ type: Types.ObjectId, default: null })
  acceptedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ type: Types.ObjectId, default: null })
  revokedBy: Types.ObjectId | null;

  createdAt: Date;
  updatedAt: Date;
}

export type AdminInviteDocument = HydratedDocument<AdminInvite>;
export const AdminInviteSchema = SchemaFactory.createForClass(AdminInvite);

/** Open = not accepted, not cancelled (it may still have expired). */
export const OPEN_INVITE = { acceptedAt: null, revokedAt: null } as const;
