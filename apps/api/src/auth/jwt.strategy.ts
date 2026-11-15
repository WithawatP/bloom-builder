import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ErrorCode } from '@bloom-builder/shared';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ApiException } from '../common/api-exception';
import type { Env } from '../config/env';
import { SessionsService } from '../users/sessions.service';
import { UsersService } from '../users/users.service';
import type { AuthUser } from './current-user.decorator';
import type { AccessTokenPayload } from './tokens.service';

/**
 * Validates the Bearer access token, then re-reads the user and its session so that disabling an
 * account, changing a role, logging out or changing the password take effect immediately instead
 * of when the short-lived access token expires.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService<Env, true>,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_ACCESS_SECRET', { infer: true }),
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthUser> {
    const { sub, sid } = payload;
    if (typeof sub !== 'string' || typeof sid !== 'string') throw unauthorized();
    const [user, sessionActive] = await Promise.all([
      this.users.findById(sub),
      this.sessions.isActive(sid, sub),
    ]);
    if (!user) throw unauthorized();
    if (user.isDisabled) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        ErrorCode.AUTH_ACCOUNT_DISABLED,
        'This account is disabled',
      );
    }
    if (!sessionActive) throw unauthorized();
    return { id: user._id.toHexString(), role: user.role, sessionId: sid };
  }
}

function unauthorized(): ApiException {
  return new ApiException(
    HttpStatus.UNAUTHORIZED,
    ErrorCode.AUTH_UNAUTHORIZED,
    'Session is not valid',
  );
}
