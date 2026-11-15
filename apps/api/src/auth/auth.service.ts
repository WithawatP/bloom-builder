import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthResponse,
  ErrorCode,
  type loginRequestSchema,
  type registerRequestSchema,
} from '@bloom-builder/shared';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { PasswordService } from '../users/password.service';
import { SessionsService } from '../users/sessions.service';
import { toUserProfile } from '../users/user.mapper';
import { type LeanUser, UsersService } from '../users/users.service';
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

function accountDisabled(): ApiException {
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
  ) {}

  /** Creates a customer account and signs it in. */
  async register(
    input: z.output<typeof registerRequestSchema>,
    userAgent: string | null,
  ): Promise<AuthResult> {
    const user = await this.users.createLocalUser(input);
    return this.startSession(user, userAgent);
  }

  async login(
    input: z.output<typeof loginRequestSchema>,
    userAgent: string | null,
  ): Promise<AuthResult> {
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
    return this.startSession(user, userAgent);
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

  private async startSession(user: LeanUser, userAgent: string | null): Promise<AuthResult> {
    const { sessionId, jti, expiresAt } = await this.sessions.create(user._id, userAgent);
    return this.issue(user, sessionId.toHexString(), jti, expiresAt);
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
