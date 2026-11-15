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

  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
