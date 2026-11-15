import { applyDecorators, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { ErrorCode, type UserRole } from '@bloom-builder/shared';
import { ApiErrorResponse } from '../common/zod-openapi';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Roles, RolesGuard } from './roles.guard';

/**
 * Requires a signed-in, non-disabled user; with roles, also one of those roles.
 * Usable on any controller or handler in any module:
 *   `@Auth()` — any signed-in user, `@Auth('admin')` — admins only.
 */
export function Auth(...roles: UserRole[]) {
  const decorators = [
    UseGuards(JwtAuthGuard, RolesGuard),
    ApiBearerAuth(),
    ApiErrorResponse(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_UNAUTHORIZED),
  ];
  if (roles.length > 0) {
    decorators.push(
      Roles(...roles),
      ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, ErrorCode.AUTH_ACCOUNT_DISABLED),
    );
  } else {
    decorators.push(ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.AUTH_ACCOUNT_DISABLED));
  }
  return applyDecorators(...decorators);
}
