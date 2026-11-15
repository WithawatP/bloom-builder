import { Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import {
  type AuthResponse,
  authResponseSchema,
  ErrorCode,
  loginRequestSchema,
  registerRequestSchema,
} from '@bloom-builder/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import type { Env } from '../config/env';
import { type AuthResult, AuthService } from './auth.service';
import {
  clearRefreshCookie,
  readRefreshCookie,
  REFRESH_COOKIE,
  setRefreshCookie,
} from './refresh-cookie';

function userAgent(req: Request): string | null {
  return req.get('user-agent')?.slice(0, 300) ?? null;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get nodeEnv() {
    return this.config.get('NODE_ENV', { infer: true });
  }

  private respond(res: Response, result: AuthResult): AuthResponse {
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, this.nodeEnv);
    return result.body;
  }

  /** Creates a customer account, signs it in and sets the refresh cookie. */
  @Post('register')
  @ApiZodResponse(HttpStatus.CREATED, authResponseSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN)
  async register(
    @ZodBody(registerRequestSchema) body: z.output<typeof registerRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.register(body, userAgent(req)));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, authResponseSchema)
  @ApiErrorResponse(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_INVALID_CREDENTIALS)
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.AUTH_ACCOUNT_DISABLED)
  async login(
    @ZodBody(loginRequestSchema) body: z.output<typeof loginRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.login(body, userAgent(req)));
  }

  /** Exchanges the refresh cookie for a new access token and a rotated refresh cookie. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_COOKIE)
  @ApiZodResponse(HttpStatus.OK, authResponseSchema)
  @ApiErrorResponse(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_REFRESH_INVALID)
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.AUTH_ACCOUNT_DISABLED)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    try {
      return this.respond(res, await this.auth.refresh(readRefreshCookie(req)));
    } catch (err) {
      clearRefreshCookie(res, this.nodeEnv);
      throw err;
    }
  }

  /** Ends the current session and clears the refresh cookie. Always 204. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(REFRESH_COOKIE)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res, this.nodeEnv);
  }
}
