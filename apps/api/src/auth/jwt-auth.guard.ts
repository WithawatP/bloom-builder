import { HttpStatus, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ErrorCode } from '@bloom-builder/shared';
import { ApiException } from '../common/api-exception';
import type { AuthUser } from './current-user.decorator';

/** Requires a valid `Authorization: Bearer <access token>`; 401 AUTH_UNAUTHORIZED otherwise. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  override handleRequest<TUser = AuthUser>(err: unknown, user: TUser | false): TUser {
    if (err) throw err;
    if (!user) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.AUTH_UNAUTHORIZED,
        'Missing or invalid access token',
      );
    }
    return user;
  }
}
