import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type Address,
  type createAddressRequestSchema,
  ErrorCode,
  type updateAddressRequestSchema,
} from '@bloom-builder/shared';
import { type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { notFound } from '../common/errors';
import { toAddress, toAddressList } from '../users/user.mapper';
import { type AddressEntry, User } from '../users/user.schema';
import { addAddress, removeAddress, setDefaultAddress, updateAddress } from './address-book';

const MAX_ATTEMPTS = 5;

type Mutation = (list: readonly AddressEntry[]) => AddressEntry[];

@Injectable()
export class AddressesService {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  async list(userId: string): Promise<Address[]> {
    return toAddressList(await this.load(userId).then((u) => u.addresses));
  }

  async get(userId: string, addressId: string): Promise<Address> {
    const { addresses } = await this.load(userId);
    const entry = addresses.find((a) => a._id.toHexString() === addressId);
    if (!entry) throw notFound('Address');
    return toAddress(entry);
  }

  create(userId: string, input: z.output<typeof createAddressRequestSchema>): Promise<Address[]> {
    return this.mutate(userId, (list) => addAddress(list, input));
  }

  update(
    userId: string,
    addressId: string,
    patch: z.output<typeof updateAddressRequestSchema>,
  ): Promise<Address[]> {
    return this.mutate(userId, (list) => updateAddress(list, addressId, patch));
  }

  remove(userId: string, addressId: string): Promise<Address[]> {
    return this.mutate(userId, (list) => removeAddress(list, addressId));
  }

  setDefault(userId: string, addressId: string): Promise<Address[]> {
    return this.mutate(userId, (list) => setDefaultAddress(list, addressId));
  }

  private async load(userId: string): Promise<{ addresses: AddressEntry[]; __v: number }> {
    const user = await this.users
      .findById(userId, { addresses: 1, __v: 1 })
      .lean<{ addresses: AddressEntry[]; __v: number }>();
    if (!user) throw notFound('User');
    return user;
  }

  /**
   * Read → compute the new list in memory → write it back only if nobody changed the user's
   * addresses in between (compare-and-set on `__v`). Concurrent requests retry, so two "first
   * address" requests can never both become the default.
   */
  private async mutate(userId: string, fn: Mutation): Promise<Address[]> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const { addresses, __v } = await this.load(userId);
      const next = fn(addresses);
      const result = await this.users.updateOne(
        { _id: new Types.ObjectId(userId), __v },
        { $set: { addresses: next }, $inc: { __v: 1 } },
        { runValidators: true },
      );
      if (result.matchedCount === 1) return toAddressList(next);
    }
    throw new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.INTERNAL_ERROR,
      'Addresses were changed concurrently, please retry',
    );
  }
}
