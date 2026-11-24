import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type AuthLinkInvalidDetails,
  EMAIL_VERIFY_TTL_HOURS,
  type EmailSentResponse,
  ErrorCode,
  type forgotPasswordRequestSchema,
  type PendingBouquet,
  PASSWORD_RESET_TTL_MINUTES,
  RATE_LIMITS,
  type registerRequestSchema,
  type resendVerificationRequestSchema,
  UNVERIFIED_ACCOUNT_TTL_DAYS,
} from '@bloom-builder/shared';
import type { Request } from 'express';
import { type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { isDuplicateKeyError } from '../common/errors';
import { EmailService } from '../email/email.service';
import { clientIp } from '../rate-limit/client-ip';
import { type RateLimitCheck, RateLimitService } from '../rate-limit/rate-limit.service';
import { PasswordService } from '../users/password.service';
import { SessionsService } from '../users/sessions.service';
import { User } from '../users/user.schema';
import type { LeanUser } from '../users/users.service';
import { type AuthResult, AuthService, accountDisabled } from './auth.service';
import { EmailToken, type EmailTokenPurpose } from './email-token.schema';
import { hashLinkToken, newLinkToken } from './link-token';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Expired / used tokens stay this long so a late click gets the right message. */
const TOKEN_KEEP_MS = 7 * DAY_MS;

const TTL_MS: Record<EmailTokenPurpose, number> = {
  verify_email: EMAIL_VERIFY_TTL_HOURS * HOUR_MS,
  reset_password: PASSWORD_RESET_TTL_MINUTES * 60_000,
};

type LeanToken = EmailToken & { _id: Types.ObjectId };

export interface VerifyResult extends AuthResult {
  next: string | null;
  bouquet: PendingBouquet | null;
}

function linkInvalid(details: AuthLinkInvalidDetails): ApiException {
  return new ApiException(
    HttpStatus.BAD_REQUEST,
    ErrorCode.AUTH_LINK_INVALID,
    'This link cannot be used',
    details,
  );
}

/** Every email the shop sends to one address, and asks for from one IP (RATE_LIMITS). */
export function emailSendChecks(email: string, ip: string): RateLimitCheck[] {
  return [
    { name: 'email:cooldown', subject: email, rule: RATE_LIMITS.emailCooldown },
    { name: 'email:addr', subject: email, rule: RATE_LIMITS.emailPerAddress },
    { name: 'email:ip', subject: ip, rule: RATE_LIMITS.emailPerIp },
  ];
}

function toStoredBouquet(bouquet: PendingBouquet | undefined) {
  if (!bouquet) return null;
  return {
    stems: bouquet.stems.map((s) => ({ flowerId: new Types.ObjectId(s.flowerId), slot: s.slot })),
    paperId: bouquet.paperId ? new Types.ObjectId(bouquet.paperId) : null,
    ribbonId: bouquet.ribbonId ? new Types.ObjectId(bouquet.ribbonId) : null,
  };
}

function fromStoredBouquet(stored: EmailToken['bouquet']): PendingBouquet | null {
  if (!stored) return null;
  return {
    stems: stored.stems.map((s) => ({
      flowerId: s.flowerId.toHexString(),
      slot: s.slot as PendingBouquet['stems'][number]['slot'],
    })),
    paperId: stored.paperId?.toHexString() ?? null,
    ribbonId: stored.ribbonId?.toHexString() ?? null,
  };
}

/**
 * M5.2: sign-up with a confirmation email (no session until the link is opened), resend, the
 * link itself (confirms + signs in + hands back where to carry on), and forgot/reset password.
 * Tokens: random, stored as SHA-256, one use, `emailTokens` (TTL index).
 */
@Injectable()
export class AccountEmailService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(EmailToken.name) private readonly tokens: Model<EmailToken>,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly auth: AuthService,
    private readonly email: EmailService,
    private readonly limits: RateLimitService,
  ) {}

  // ---------- sign-up ----------

  /**
   * Creates the account unconfirmed (deleted by a TTL index if never confirmed) and emails the
   * link. A second sign-up for an address that was never confirmed replaces the first (name,
   * password) — only the mailbox owner can finish either. 409 EMAIL_TAKEN once confirmed.
   */
  async register(
    input: z.output<typeof registerRequestSchema>,
    req: Request,
  ): Promise<EmailSentResponse> {
    const ip = clientIp(req);
    await this.limits.consume([
      { name: 'register:ip', subject: ip, rule: RATE_LIMITS.registerPerIp },
      ...emailSendChecks(input.email, ip),
    ]);

    const now = new Date();
    const unverifiedExpiresAt = new Date(now.getTime() + UNVERIFIED_ACCOUNT_TTL_DAYS * DAY_MS);
    const passwordHash = await this.passwords.hash(input.password);
    const existing = await this.users.findOne({ email: input.email }).lean<LeanUser>();
    if (existing?.emailVerifiedAt || existing?.isDisabled) throw emailTaken();

    let user: LeanUser | null;
    if (existing) {
      user = await this.users
        .findOneAndUpdate(
          { _id: existing._id, emailVerifiedAt: null },
          {
            $set: {
              passwordHash,
              name: input.name,
              phone: input.phone ?? null,
              locale: input.locale ?? existing.locale,
              unverifiedExpiresAt,
            },
          },
          { returnDocument: 'after' },
        )
        .lean<LeanUser>();
      if (!user) throw emailTaken();
    } else {
      try {
        const doc = await this.users.create({
          email: input.email,
          passwordHash,
          name: input.name,
          phone: input.phone ?? null,
          locale: input.locale,
          role: 'customer',
          authProviders: [{ provider: 'local' }],
          emailVerifiedAt: null,
          unverifiedExpiresAt,
        });
        user = doc.toObject<LeanUser>();
      } catch (err) {
        if (isDuplicateKeyError(err)) throw emailTaken();
        throw err;
      }
    }

    await this.sendVerification(user, req, { next: input.next, bouquet: input.bouquet });
    return { email: user.email };
  }

  /**
   * Sends a new confirmation link. Same 202 answer whether the address is unknown, already
   * confirmed or disabled, so it reveals nothing; only an unconfirmed account gets an email.
   */
  async resendVerification(
    input: z.output<typeof resendVerificationRequestSchema>,
    req: Request,
  ): Promise<EmailSentResponse> {
    await this.limits.consume(emailSendChecks(input.email, clientIp(req)));
    const user = await this.users.findOne({ email: input.email }).lean<LeanUser>();
    if (user && !user.emailVerifiedAt && !user.isDisabled) {
      let carry: { next?: string; bouquet?: PendingBouquet } = {
        next: input.next,
        bouquet: input.bouquet,
      };
      if (!input.next && !input.bouquet) {
        // Keep where the sign-up wanted to go.
        const previous = await this.tokens
          .findOne({ userId: user._id, purpose: 'verify_email' })
          .sort({ createdAt: -1 })
          .lean<LeanToken>();
        carry = {
          next: previous?.next ?? undefined,
          bouquet: fromStoredBouquet(previous?.bouquet ?? null) ?? undefined,
        };
      }
      await this.users.updateOne(
        { _id: user._id, emailVerifiedAt: null },
        {
          $set: {
            unverifiedExpiresAt: new Date(Date.now() + UNVERIFIED_ACCOUNT_TTL_DAYS * DAY_MS),
          },
        },
      );
      await this.sendVerification(user, req, carry);
    }
    return { email: input.email };
  }

  private async sendVerification(
    user: LeanUser,
    req: Request,
    carry: { next?: string; bouquet?: PendingBouquet },
  ): Promise<void> {
    const token = await this.issue('verify_email', user._id, {
      next: carry.next ?? null,
      bouquet: toStoredBouquet(carry.bouquet),
    });
    await this.email.sendLink({
      kind: 'verify_email',
      to: user.email,
      name: user.name,
      locale: user.locale,
      token,
      origin: this.email.linkOrigin(req),
    });
  }

  /** Confirms the address and signs in; returns where the sign-up wanted to carry on. */
  async verifyEmail(rawToken: string, userAgent: string | null): Promise<VerifyResult> {
    const token = await this.claim('verify_email', rawToken);
    const user = await this.users
      .findOneAndUpdate(
        { _id: token.userId },
        { $set: { emailVerifiedAt: new Date() }, $unset: { unverifiedExpiresAt: 1 } },
        { returnDocument: 'after' },
      )
      .lean<LeanUser>();
    // Keep the first confirmation date if it was already confirmed (e.g. by a password reset).
    if (!user) throw linkInvalid({ reason: 'unknown' });
    if (user.isDisabled) throw accountDisabled();
    const session = await this.auth.signIn(user, userAgent);
    return { ...session, next: token.next, bouquet: fromStoredBouquet(token.bouquet) };
  }

  // ---------- forgot / reset password ----------

  /** Same 202 answer for any address; only an existing, enabled account gets a link. */
  async forgotPassword(
    input: z.output<typeof forgotPasswordRequestSchema>,
    req: Request,
  ): Promise<EmailSentResponse> {
    await this.limits.consume(emailSendChecks(input.email, clientIp(req)));
    const user = await this.users.findOne({ email: input.email }).lean<LeanUser>();
    if (user && !user.isDisabled) {
      const token = await this.issue('reset_password', user._id, {});
      await this.email.sendLink({
        kind: 'reset_password',
        to: user.email,
        name: user.name,
        locale: user.locale,
        token,
        origin: this.email.linkOrigin(req),
      });
    }
    return { email: input.email };
  }

  /**
   * New password → every session of the account ends, every other reset link stops working, the
   * email counts as confirmed (the link proved the mailbox) → signed in here.
   */
  async resetPassword(
    rawToken: string,
    password: string,
    userAgent: string | null,
  ): Promise<AuthResult> {
    const found = await this.find('reset_password', rawToken);
    const owner = await this.users.findById(found.userId).lean<LeanUser>();
    if (!owner) throw linkInvalid({ reason: 'unknown' });
    if (owner.isDisabled) throw accountDisabled();
    const token = await this.claim('reset_password', rawToken);

    const passwordHash = await this.passwords.hash(password);
    const user = await this.users
      .findOneAndUpdate(
        { _id: token.userId },
        {
          $set: { passwordHash, emailVerifiedAt: owner.emailVerifiedAt ?? new Date() },
          $unset: { unverifiedExpiresAt: 1 },
        },
        { returnDocument: 'after' },
      )
      .lean<LeanUser>();
    if (!user) throw linkInvalid({ reason: 'unknown' });
    await this.tokens.updateMany(
      { userId: user._id, purpose: 'reset_password', usedAt: null },
      { $set: { usedAt: new Date() } },
    );
    await this.sessions.revokeAllForUser(user._id);
    return this.auth.signIn(user, userAgent);
  }

  // ---------- tokens ----------

  /** Stores a new token's hash; returns the token for the link. */
  async issue(
    purpose: EmailTokenPurpose,
    userId: Types.ObjectId,
    extra: Partial<Pick<EmailToken, 'next' | 'bouquet'>>,
    now = new Date(),
  ): Promise<string> {
    const { token, hash } = newLinkToken();
    const expiresAt = new Date(now.getTime() + TTL_MS[purpose]);
    await this.tokens.create({
      purpose,
      userId,
      tokenHash: hash,
      expiresAt,
      purgeAt: new Date(expiresAt.getTime() + TOKEN_KEEP_MS),
      usedAt: null,
      next: extra.next ?? null,
      bouquet: extra.bouquet ?? null,
    });
    return token;
  }

  /** The token if it can still be used; else 400 AUTH_LINK_INVALID with the reason. */
  private async find(purpose: EmailTokenPurpose, rawToken: string): Promise<LeanToken> {
    const token = await this.tokens
      .findOne({ tokenHash: hashLinkToken(rawToken), purpose })
      .lean<LeanToken>();
    if (!token) throw linkInvalid({ reason: 'unknown' });
    if (token.usedAt) throw linkInvalid({ reason: 'used' });
    if (token.expiresAt.getTime() <= Date.now()) {
      const user = await this.users.findById(token.userId).lean<LeanUser>();
      // Offer a new link only where one would be sent.
      const offer =
        user && !user.isDisabled && (purpose === 'reset_password' || !user.emailVerifiedAt);
      throw linkInvalid(offer ? { reason: 'expired', email: user.email } : { reason: 'expired' });
    }
    return token;
  }

  /** Marks the token used — atomically, so two clicks cannot both succeed. */
  private async claim(purpose: EmailTokenPurpose, rawToken: string): Promise<LeanToken> {
    const found = await this.find(purpose, rawToken);
    const claimed = await this.tokens
      .findOneAndUpdate(
        { _id: found._id, usedAt: null, expiresAt: { $gt: new Date() } },
        { $set: { usedAt: new Date() } },
        { returnDocument: 'after' },
      )
      .lean<LeanToken>();
    if (!claimed) throw linkInvalid({ reason: 'used' });
    return claimed;
  }
}

function emailTaken(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    ErrorCode.EMAIL_TAKEN,
    'Email is already registered',
  );
}
