// Pure address-book operations. They take the user's current addresses and return the new list,
// keeping the invariant: when there is at least one address, exactly one has isDefault = true.

import { HttpStatus } from '@nestjs/common';
import {
  type createAddressRequestSchema,
  ErrorCode,
  MAX_ADDRESSES_PER_USER,
  type updateAddressRequestSchema,
  type ValidationIssue,
} from '@bloom-builder/shared';
import { checkServiceArea, type ServiceAreaInput } from '@bloom-builder/shared/thai-address';
import { Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { notFound } from '../common/errors';
import type { AddressEntry } from '../users/user.schema';

type CreateInput = z.output<typeof createAddressRequestSchema>;
type UpdateInput = z.output<typeof updateAddressRequestSchema>;

function findIndex(list: readonly AddressEntry[], id: string): number {
  const index = list.findIndex((a) => a._id.toHexString() === id);
  if (index === -1) throw notFound('Address');
  return index;
}

/**
 * The district and subdistrict must belong to the province (CLAUDE.md rule 9). The province
 * itself is already checked by the request schema (ADDRESS_PROVINCE_NOT_SERVED).
 */
export function assertInServiceArea(address: ServiceAreaInput): void {
  const result = checkServiceArea(address);
  if (result.ok) return;
  const message = `This ${result.field} is not part of the selected province`;
  const details: ValidationIssue[] = [
    { path: result.field, message, code: ErrorCode.ADDRESS_OUT_OF_AREA },
  ];
  throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.ADDRESS_OUT_OF_AREA, message, details);
}

function withDefault(list: readonly AddressEntry[], defaultId: Types.ObjectId): AddressEntry[] {
  return list.map((a) => ({ ...a, isDefault: a._id.equals(defaultId) }));
}

/** Repairs the invariant: keeps the first default if any, otherwise promotes the first address. */
export function normalizeDefault(list: readonly AddressEntry[]): AddressEntry[] {
  const first = list.find((a) => a.isDefault) ?? list[0];
  return first ? withDefault(list, first._id) : [];
}

export function addAddress(
  list: readonly AddressEntry[],
  input: CreateInput,
  id: Types.ObjectId = new Types.ObjectId(),
): AddressEntry[] {
  if (list.length >= MAX_ADDRESSES_PER_USER) {
    throw new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.ADDRESS_LIMIT_REACHED,
      `At most ${MAX_ADDRESSES_PER_USER} addresses per account`,
      { max: MAX_ADDRESSES_PER_USER },
    );
  }
  assertInServiceArea(input);
  const { isDefault, note, ...fields } = input;
  const entry: AddressEntry = { _id: id, ...fields, note: note ?? null, isDefault: false };
  const next = [...list, entry];
  return list.length === 0 || isDefault === true ? withDefault(next, id) : normalizeDefault(next);
}

export function updateAddress(
  list: readonly AddressEntry[],
  id: string,
  patch: UpdateInput,
): AddressEntry[] {
  const index = findIndex(list, id);
  // zod omits absent keys, so spreading only overwrites the fields that were sent.
  const { note, ...fields } = patch;
  const updated: AddressEntry = { ...(list[index] as AddressEntry), ...fields };
  // Only re-check the area when it changes, so older addresses can still get a new label.
  const areaChanged = ['province', 'district', 'subdistrict'].some((key) => key in fields);
  if (areaChanged) assertInServiceArea(updated);
  if (note !== undefined) updated.note = note === '' ? null : note;
  return list.map((entry, i) => (i === index ? updated : entry));
}

/** Removes an address; if it was the default, the oldest remaining one becomes the default. */
export function removeAddress(list: readonly AddressEntry[], id: string): AddressEntry[] {
  const index = findIndex(list, id);
  return normalizeDefault(list.filter((_, i) => i !== index));
}

export function setDefaultAddress(list: readonly AddressEntry[], id: string): AddressEntry[] {
  const index = findIndex(list, id);
  return withDefault(list, (list[index] as AddressEntry)._id);
}
