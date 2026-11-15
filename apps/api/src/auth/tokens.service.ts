import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { UserRole } from '@bloom-builder/shared';
import type { Env } from '../config/env';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  /** Refresh session id. */
  sid: string;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  /** One-time id; its hash is stored on the session and replaced on every refresh. */
  jti: string;
}

@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  signAccess(payload: AccessTokenPayload): Promise<string> {
    return this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      expiresIn: this.accessTtlSeconds,
      algorithm: 'HS256',
    });
  }

  signRefresh(payload: RefreshTokenPayload, expiresAt: Date): Promise<string> {
    return this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
      expiresIn: Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
      algorithm: 'HS256',
    });
  }

  /** The payload of a correctly signed, unexpired refresh token, or null. */
  async verifyRefresh(token: string): Promise<RefreshTokenPayload | null> {
    try {
      const payload = await this.jwt.verifyAsync<Partial<RefreshTokenPayload>>(token, {
        secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
        algorithms: ['HS256'],
      });
      const { sub, sid, jti } = payload;
      if (typeof sub !== 'string' || typeof sid !== 'string' || typeof jti !== 'string')
        return null;
      return { sub, sid, jti };
    } catch {
      return null;
    }
  }
}
