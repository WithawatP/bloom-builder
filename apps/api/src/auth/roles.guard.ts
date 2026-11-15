import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, type UserRole } from '@bloom-builder/shared';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception';
import type { AuthUser } from './current-user.decorator';

export const ROLES_KEY = 'roles';

/** Restricts a route or controller to these roles (method metadata overrides class metadata). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/** Runs after JwtAuthGuard. 403 FORBIDDEN when the user's role is not allowed. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const user = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>().user;
    if (user && roles.includes(user.role)) return true;
    throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, 'Insufficient role');
  }
}
