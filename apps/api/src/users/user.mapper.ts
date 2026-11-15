import type { Address, UserProfile } from '@bloom-builder/shared';
import type { AddressEntry, User } from './user.schema';
import type { Types } from 'mongoose';

type UserLike = User & { _id: Types.ObjectId };

export function toUserProfile(user: UserLike): UserProfile {
  return {
    id: user._id.toHexString(),
    email: user.email,
    role: user.role,
    name: user.name,
    phone: user.phone ?? null,
    locale: user.locale,
    authProviders: user.authProviders.map((p) => p.provider),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function toAddress(entry: AddressEntry): Address {
  return {
    id: entry._id.toHexString(),
    label: entry.label,
    recipientName: entry.recipientName,
    recipientPhone: entry.recipientPhone,
    line1: entry.line1,
    subdistrict: entry.subdistrict,
    district: entry.district,
    province: entry.province,
    postcode: entry.postcode,
    note: entry.note ?? null,
    isDefault: entry.isDefault,
  };
}

/** Default first, then in the order they were added. */
export function toAddressList(entries: readonly AddressEntry[]): Address[] {
  return [...entries].sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).map(toAddress);
}
