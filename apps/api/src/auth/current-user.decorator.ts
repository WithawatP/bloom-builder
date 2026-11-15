import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { UserRole } from '@bloom-builder/shared';
import type { Request } from 'express';

/** What JwtStrategy puts on `req.user` for authenticated requests. */
export interface AuthUser {
  id: string;
  role: UserRole;
  /** Refresh session the access token was issued for. */
  sessionId: string;
}

/** Injects the authenticated user. Only valid on routes guarded by `@Auth()`. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
  if (!req.user) throw new Error('@CurrentUser() used on a route without @Auth()');
  return req.user;
});
