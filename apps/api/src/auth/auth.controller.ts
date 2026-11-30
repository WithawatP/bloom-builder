import { Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import {
  type AuthResponse,
  authResponseSchema,
  type EmailSentResponse,
  emailSentResponseSchema,
  ErrorCode,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  type VerifyEmailResponse,
  verifyEmailRequestSchema,
  verifyEmailResponseSchema,
} from '@bloom-builder/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import type { Env } from '../config/env';
import { AccountEmailService } from './account-email.service';
import { type AuthResult, AuthService } from './auth.service';
import {
  clearRefreshCookie,
  readRefreshCookie,
  REFRESH_COOKIE,
  type RefreshCookieEnv,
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
    private readonly accountEmail: AccountEmailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get cookieEnv(): RefreshCookieEnv {
    return {
      NODE_ENV: this.config.get('NODE_ENV', { infer: true }),
      WEB_PROXY_PATH: this.config.get('WEB_PROXY_PATH', { infer: true }),
    };
  }

  private respond(res: Response, result: AuthResult): AuthResponse {
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, this.cookieEnv);
    return result.body;
  }

  /**
   * (M5.2) Creates a customer account and emails a confirmation link — no session yet. `next` /
   * `bouquet` come back when the link is opened (POST /auth/verify-email).
   */
  @Post('register')
  @ApiZodResponse(HttpStatus.CREATED, emailSentResponseSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN)
  @ApiErrorResponse(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED)
  @ApiErrorResponse(HttpStatus.BAD_GATEWAY, ErrorCode.EMAIL_DELIVERY_FAILED)
  register(
    @ZodBody(registerRequestSchema) body: z.output<typeof registerRequestSchema>,
    @Req() req: Request,
  ): Promise<EmailSentResponse> {
    return this.accountEmail.register(body, req);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, authResponseSchema)
  @ApiErrorResponse(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_INVALID_CREDENTIALS)
  @ApiErrorResponse(
    HttpStatus.FORBIDDEN,
    ErrorCode.AUTH_ACCOUNT_DISABLED,
    ErrorCode.EMAIL_NOT_VERIFIED,
  )
  @ApiErrorResponse(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED)
  async login(
    @ZodBody(loginRequestSchema) body: z.output<typeof loginRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.login(body, req));
  }

  /** (M5.2) A new confirmation link. 202 for any address (reveals nothing). */
  @Post('verify-email/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiZodResponse(HttpStatus.ACCEPTED, emailSentResponseSchema)
  @ApiErrorResponse(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED)
  @ApiErrorResponse(HttpStatus.BAD_GATEWAY, ErrorCode.EMAIL_DELIVERY_FAILED)
  resendVerification(
    @ZodBody(resendVerificationRequestSchema)
    body: z.output<typeof resendVerificationRequestSchema>,
    @Req() req: Request,
  ): Promise<EmailSentResponse> {
    return this.accountEmail.resendVerification(body, req);
  }

  /** (M5.2) Opens the confirmation link: confirms the email and signs in. */
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, verifyEmailResponseSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.AUTH_LINK_INVALID)
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.AUTH_ACCOUNT_DISABLED)
  async verifyEmail(
    @ZodBody(verifyEmailRequestSchema) body: z.output<typeof verifyEmailRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VerifyEmailResponse> {
    const result = await this.accountEmail.verifyEmail(body.token, userAgent(req));
    return { ...this.respond(res, result), next: result.next, bouquet: result.bouquet };
  }

  /** (M5.2) Emails a reset link to an existing account. 202 for any address. */
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiZodResponse(HttpStatus.ACCEPTED, emailSentResponseSchema)
  @ApiErrorResponse(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED)
  @ApiErrorResponse(HttpStatus.BAD_GATEWAY, ErrorCode.EMAIL_DELIVERY_FAILED)
  forgotPassword(
    @ZodBody(forgotPasswordRequestSchema) body: z.output<typeof forgotPasswordRequestSchema>,
    @Req() req: Request,
  ): Promise<EmailSentResponse> {
    return this.accountEmail.forgotPassword(body, req);
  }

  /** (M5.2) New password from the reset link: every other session ends, then signed in here. */
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, authResponseSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.AUTH_LINK_INVALID, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.AUTH_ACCOUNT_DISABLED)
  async resetPassword(
    @ZodBody(resetPasswordRequestSchema) body: z.output<typeof resetPasswordRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(
      res,
      await this.accountEmail.resetPassword(body.token, body.password, userAgent(req)),
    );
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
      clearRefreshCookie(res, this.cookieEnv);
      throw err;
    }
  }

  /** Ends the current session and clears the refresh cookie. Always 204. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(REFRESH_COOKIE)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res, this.cookieEnv);
  }
}
