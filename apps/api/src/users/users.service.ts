import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type changePasswordRequestSchema,
  ErrorCode,
  type Locale,
  type updateMeRequestSchema,
  type UserProfile,
} from '@bloom-builder/shared';
import { type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { isDuplicateKeyError, notFound } from '../common/errors';
import { PasswordService } from './password.service';
import { SessionsService } from './sessions.service';
import { toUserProfile } from './user.mapper';
import { User } from './user.schema';

export type LeanUser = User & { _id: Types.ObjectId };

export interface NewLocalUser {
  email: string;
  password: string;
  name: string;
  phone?: string;
  locale?: Locale;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
  ) {}

  async findById(id: string | Types.ObjectId): Promise<LeanUser | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.users.findById(id).lean<LeanUser>();
  }

  /** Includes passwordHash — for login only. */
  async findByEmailWithPassword(email: string): Promise<LeanUser | null> {
    return this.users
      .findOne({ email: email.trim().toLowerCase() })
      .select('+passwordHash')
      .lean<LeanUser>();
  }

  async getProfile(id: string): Promise<UserProfile> {
    const user = await this.findById(id);
    if (!user) throw notFound('User');
    return toUserProfile(user);
  }

  /** Creates a customer with an email/password login. 409 EMAIL_TAKEN on a duplicate email. */
  async createLocalUser(input: NewLocalUser): Promise<LeanUser> {
    const passwordHash = await this.passwords.hash(input.password);
    try {
      const doc = await this.users.create({
        email: input.email,
        passwordHash,
        name: input.name,
        phone: input.phone ?? null,
        locale: input.locale,
        role: 'customer',
        authProviders: [{ provider: 'local' }],
      });
      const { passwordHash: _hash, ...user } = doc.toObject<LeanUser>();
      return user;
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.EMAIL_TAKEN,
          'Email is already registered',
        );
      }
      throw err;
    }
  }

  async updateProfile(
    id: string,
    patch: z.output<typeof updateMeRequestSchema>,
  ): Promise<UserProfile> {
    const $set: Partial<Pick<User, 'name' | 'phone' | 'locale'>> = {};
    if (patch.name !== undefined) $set.name = patch.name;
    if (patch.phone !== undefined) $set.phone = patch.phone;
    if (patch.locale !== undefined) $set.locale = patch.locale;

    const user = await this.users
      .findByIdAndUpdate(id, { $set }, { returnDocument: 'after' })
      .lean<LeanUser>();
    if (!user) throw notFound('User');
    return toUserProfile(user);
  }

  /** Verifies the current password, stores the new hash and signs out every other session. */
  async changePassword(
    id: string,
    currentSessionId: string,
    input: z.output<typeof changePasswordRequestSchema>,
  ): Promise<void> {
    const user = await this.users.findById(id).select('+passwordHash').lean<LeanUser>();
    if (!user) throw notFound('User');
    if (
      !user.passwordHash ||
      !(await this.passwords.verify(user.passwordHash, input.currentPassword))
    ) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AUTH_CURRENT_PASSWORD_INCORRECT,
        'Current password is incorrect',
      );
    }
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.users.updateOne({ _id: user._id }, { $set: { passwordHash } });
    await this.sessions.revokeAllForUser(user._id, currentSessionId);
  }
}
