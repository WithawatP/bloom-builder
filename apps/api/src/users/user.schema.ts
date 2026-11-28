import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  AUTH_PROVIDERS,
  type AuthProviderName,
  DEFAULT_LOCALE,
  DELIVERY_PROVINCES,
  type DeliveryProvince,
  LOCALES,
  type Locale,
  USER_ROLES,
  type UserRole,
} from '@bloom-builder/shared';
import { type HydratedDocument, Types } from 'mongoose';

@Schema({ _id: false })
export class AuthProvider {
  @Prop({ type: String, required: true, enum: AUTH_PROVIDERS })
  provider: AuthProviderName;

  /** External account id (LINE user id). Unused for `local`. */
  @Prop({ type: String })
  providerId?: string;
}
const AuthProviderSchema = SchemaFactory.createForClass(AuthProvider);

@Schema({ _id: true })
export class AddressEntry {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  label: string;

  @Prop({ type: String, required: true })
  recipientName: string;

  @Prop({ type: String, required: true })
  recipientPhone: string;

  @Prop({ type: String, required: true })
  line1: string;

  @Prop({ type: String, required: true })
  subdistrict: string;

  @Prop({ type: String, required: true })
  district: string;

  @Prop({ type: String, required: true, enum: DELIVERY_PROVINCES })
  province: DeliveryProvince;

  @Prop({ type: String, required: true })
  postcode: string;

  @Prop({ type: String, default: null })
  note: string | null;

  @Prop({ type: Boolean, required: true, default: false })
  isDefault: boolean;
}
export const AddressEntrySchema = SchemaFactory.createForClass(AddressEntry);

@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  email: string;

  /**
   * argon2id hash; not selected by default. Absent for accounts that only sign in through a
   * provider (future LINE).
   */
  @Prop({ type: String, select: false })
  passwordHash?: string;

  @Prop({ type: String, required: true, enum: USER_ROLES, default: 'customer' })
  role: UserRole;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, default: null })
  phone: string | null;

  @Prop({ type: String, required: true, enum: LOCALES, default: DEFAULT_LOCALE })
  locale: Locale;

  @Prop({ type: [AuthProviderSchema], default: () => [{ provider: 'local' }] })
  authProviders: AuthProvider[];

  /** Embedded (few per user, always read with the user). Exactly one isDefault when non-empty. */
  @Prop({ type: [AddressEntrySchema], default: [] })
  addresses: AddressEntry[];

  /** Soft "delete" for customers — disabled accounts cannot sign in or refresh. */
  @Prop({ type: Boolean, required: true, default: false })
  isDisabled: boolean;

  /**
   * (M5.2) When the address was confirmed (email link, password reset or an invitation). Null =
   * not yet: the account cannot sign in. Accounts from before M5.2 were migrated as confirmed
   * (`pnpm --filter api migrate:email-verified`).
   */
  @Prop({ type: Date, default: null })
  emailVerifiedAt: Date | null;

  /**
   * (M5.2) Set on sign-up, removed when the email is confirmed: a TTL index deletes accounts never
   * confirmed by then (UNVERIFIED_ACCOUNT_TTL_DAYS) — works on any host, no cron needed.
   */
  @Prop({ type: Date })
  unverifiedExpiresAt?: Date;

  /** (M5.2) When the current admin role was given; null for customers. */
  @Prop({ type: Date, default: null })
  adminSince: Date | null;

  /** (M5.2) The admin whose invitation made this account an admin; null for the seeded admin. */
  @Prop({ type: Types.ObjectId, default: null })
  adminInvitedBy: Types.ObjectId | null;

  /**
   * (M5.3, #8) Written by every checkout inside its transaction, so a checkout and the owner
   * deleting this account touch the same document: MongoDB lets only one of them commit and the
   * other retries — no order is ever left without its customer.
   */
  @Prop({ type: Date, default: null })
  lastCheckoutAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ unverifiedExpiresAt: 1 }, { expireAfterSeconds: 0 });
UserSchema.index({ role: 1 });
