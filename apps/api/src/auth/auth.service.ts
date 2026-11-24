import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type AuthResponse,
  ErrorCode,
  type loginRequestSchema,
  RATE_LIMITS,
} from '@bloom-builder/shared';
import type { Request } from 'express';
import type { Model } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { clientIp } from '../rate-limit/client-ip';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { AdminInvite, OPEN_INVITE } from '../team/admin-invite.schema';
import { User } from '../users/user.schema';
import { OwnerService } from '../users/owner.service';
import { PasswordService } from '../users/password.service';
import { SessionsService } from '../users/sessions.service';
import { toUserProfile } from '../users/user.mapper';
import { type LeanUser, UsersService } from '../users/users.service';
import { hashLinkToken } from './link-token';
import { TokensService } from './tokens.service';

/** What the controller needs: the JSON body plus the refresh token to put in the cookie. */
export interface AuthResult {
  body: AuthResponse;
  refreshToken: string;
  refreshExpiresAt: Date;
}

function refreshInvalid(): ApiException {
  return new ApiException(
    HttpStatus.UNAUTHORIZED,
    ErrorCode.AUTH_REFRESH_INVALID,
    'Refresh token is missing, invalid or expired',
  );
}

export function accountDisabled(): ApiException {
  return new ApiException(
    HttpStatus.FORBIDDEN,
    ErrorCode.AUTH_ACCOUNT_DISABLED,
    'This account is disabled',
  );
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly tokens: TokensService,
    private readonly limits: RateLimitService,
    private readonly owner: OwnerService,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(AdminInvite.name) private readonly invites: Model<AdminInvite>,
  ) {}

  /**
   * Email + password. Order matters (M5.2): rate limits (IP and email) → password → disabled →
   * email confirmed, so neither "disabled" nor "not confirmed" tells a guesser anything before the
   * password is right.
   */
  async login(input: z.output<typeof loginRequestSchema>, req: Request): Promise<AuthResult> {
    await this.limits.consume([
      { name: 'login:ip', subject: clientIp(req), rule: RATE_LIMITS.loginPerIp },
      { name: 'login:email', subject: input.email, rule: RATE_LIMITS.loginPerEmail },
    ]);
    const userAgent = req.get('user-agent')?.slice(0, 300) ?? null;
    const user = await this.users.findByEmailWithPassword(input.email);
    const valid = user?.passwordHash
      ? await this.passwords.verify(user.passwordHash, input.password)
      : await this.passwords.verifyDummy(input.password);
    if (!user || !valid) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        'Incorrect email or password',
      );
    }
    // Checked after the password so a disabled account doesn't reveal itself to guessers.
    if (user.isDisabled) throw accountDisabled();
    if (!user.emailVerifiedAt) {
      // An open invitation to this address proves the mailbox as well as the email link does.
      if (input.inviteToken && (await this.hasOpenInvite(input.inviteToken, user.email))) {
        await this.userModel.updateOne(
          { _id: user._id, emailVerifiedAt: null },
          { $set: { emailVerifiedAt: new Date() }, $unset: { unverifiedExpiresAt: 1 } },
        );
      } else {
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          ErrorCode.EMAIL_NOT_VERIFIED,
          'Confirm your email address first',
          { email: user.email },
        );
      }
    }
    return this.signIn(user, userAgent);
  }

  private async hasOpenInvite(token: string, email: string): Promise<boolean> {
    const found = await this.invites.exists({
      tokenHash: hashLinkToken(token),
      email,
      ...OPEN_INVITE,
      expiresAt: { $gt: new Date() },
    });
    return found !== null;
  }

  /** Rotates the refresh token: the presented one stops working, a new one is returned. */
  async refresh(refreshToken: string | undefined): Promise<AuthResult> {
    if (!refreshToken) throw refreshInvalid();
    const payload = await this.tokens.verifyRefresh(refreshToken);
    if (!payload) throw refreshInvalid();

    const rotated = await this.sessions.rotate(payload.sid, payload.sub, payload.jti);
    if (!rotated.ok) throw refreshInvalid();

    const user = await this.users.findById(payload.sub);
    if (!user) {
      await this.sessions.revoke(payload.sid);
      throw refreshInvalid();
    }
    if (user.isDisabled) {
      await this.sessions.revoke(payload.sid);
      throw accountDisabled();
    }
    return this.issue(user, payload.sid, rotated.jti, rotated.session.expiresAt);
  }

  /** Ends the session of the presented refresh token. Always succeeds. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const payload = await this.tokens.verifyRefresh(refreshToken);
    if (payload) await this.sessions.revoke(payload.sid);
  }

  /** Starts a new session (refresh cookie + access token) for a user already checked. */
  async signIn(user: LeanUser, userAgent: string | null): Promise<AuthResult> {
    const current = await this.owner.ensureIfOwner(user);
    const { sessionId, jti, expiresAt } = await this.sessions.create(current._id, userAgent);
    return this.issue(current, sessionId.toHexString(), jti, expiresAt);
  }

  private async issue(
    user: LeanUser,
    sessionId: string,
    jti: string,
    expiresAt: Date,
  ): Promise<AuthResult> {
    const sub = user._id.toHexString();
    const [accessToken, refreshToken] = await Promise.all([
      this.tokens.signAccess({ sub, role: user.role, sid: sessionId }),
      this.tokens.signRefresh({ sub, sid: sessionId, jti }, expiresAt),
    ]);
    return {
      body: {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: this.tokens.accessTtlSeconds,
        user: toUserProfile(user),
      },
      refreshToken,
      refreshExpiresAt: expiresAt,
    };
  }
}
