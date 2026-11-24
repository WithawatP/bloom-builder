import { HttpStatus, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { ErrorCode } from '@bloom-builder/shared';
import type { Model } from 'mongoose';
import { ApiException } from '../common/api-exception';
import type { Env } from '../config/env';
import { User } from './user.schema';
import type { LeanUser } from './users.service';

export function ownerProtected(): ApiException {
  return new ApiException(
    HttpStatus.FORBIDDEN,
    ErrorCode.OWNER_PROTECTED,
    "The owner's account cannot be changed this way",
  );
}

/**
 * The owner (OWNER_EMAIL) is always an active, confirmed admin, so the shop can never lose its last
 * admin. Applied when the api boots and whenever that account signs in; every route that could
 * remove, disable or re-invite it answers 403 OWNER_PROTECTED.
 */
@Injectable()
export class OwnerService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Owner');
  private readonly email: string;

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    config: ConfigService<Env, true>,
  ) {
    this.email = config.get('OWNER_EMAIL', { infer: true });
  }

  isOwnerEmail(email: string): boolean {
    return this.email !== '' && email.trim().toLowerCase() === this.email;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.email === '') return;
    const owner = await this.ensure();
    if (owner) return;
    const unconfirmed = await this.users.exists({ email: this.email });
    if (unconfirmed) {
      this.logger.warn('The OWNER_EMAIL account has not confirmed its email yet');
    }
  }

  /**
   * Makes the owner's account an active admin, keeping `adminSince` when it already was one.
   * Only once its mailbox is proven (emailVerifiedAt set): anyone can sign up with the owner's
   * address, and promoting that unconfirmed account would hand them the back office. Idempotent;
   * returns the account, or null when there is none (yet).
   */
  async ensure(): Promise<LeanUser | null> {
    if (this.email === '') return null;
    return this.users.collection.findOneAndUpdate(
      { email: this.email, emailVerifiedAt: { $ne: null } },
      [
        {
          $set: {
            role: 'admin',
            isDisabled: false,
            adminSince: {
              $cond: [{ $eq: ['$role', 'admin'] }, { $ifNull: ['$adminSince', '$$NOW'] }, '$$NOW'],
            },
          },
        },
        { $unset: 'unverifiedExpiresAt' },
      ],
      { returnDocument: 'after', projection: { passwordHash: 0 } },
    ) as Promise<LeanUser | null>;
  }

  /** The owner signs in through the usual paths; this keeps the guarantee on every sign-in. */
  async ensureIfOwner(user: LeanUser): Promise<LeanUser> {
    if (!this.isOwnerEmail(user.email) || !user.emailVerifiedAt) return user;
    return (await this.ensure()) ?? user;
  }

  assertNotOwner(user: Pick<User, 'email'>): void {
    if (this.isOwnerEmail(user.email)) throw ownerProtected();
  }
}
