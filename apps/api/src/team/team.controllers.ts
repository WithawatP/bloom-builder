import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import {
  type AuthResponse,
  authResponseSchema,
  createInviteRequestSchema,
  ErrorCode,
  type InviteInfo,
  inviteInfoSchema,
  inviteRegisterRequestSchema,
  inviteTokenRequestSchema,
  type Team,
  type TeamInvite,
  teamInviteSchema,
  teamSchema,
  type UserProfile,
  userProfileSchema,
} from '@bloom-builder/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { setRefreshCookie } from '../auth/refresh-cookie';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import type { Env } from '../config/env';
import { TeamService } from './team.service';

/** Back office: GET /admin/team, invitations, removing an admin (M5.2). */
@ApiTags('admin/team')
@Auth('admin')
@Controller('admin/team')
export class AdminTeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, teamSchema)
  get(): Promise<Team> {
    return this.team.getTeam();
  }

  /** Emails an invitation (an address with an open one gets a new link). */
  @Post('invites')
  @ApiZodResponse(HttpStatus.CREATED, teamInviteSchema)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.INVITE_ALREADY_ADMIN)
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.OWNER_PROTECTED)
  @ApiErrorResponse(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED)
  @ApiErrorResponse(HttpStatus.BAD_GATEWAY, ErrorCode.EMAIL_DELIVERY_FAILED)
  invite(
    @CurrentUser() admin: AuthUser,
    @ZodBody(createInviteRequestSchema) body: z.output<typeof createInviteRequestSchema>,
    @Req() req: Request,
  ): Promise<TeamInvite> {
    return this.team.invite(admin.id, body, req);
  }

  @Post('invites/:id/resend')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, teamInviteSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED)
  resend(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Req() req: Request,
  ): Promise<TeamInvite> {
    return this.team.resendInvite(admin.id, id, req);
  }

  @Delete('invites/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  revoke(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<void> {
    return this.team.revokeInvite(admin.id, id);
  }

  /** The admin becomes a customer again (takes effect on their next request). */
  @Delete('members/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.ADMIN_SELF_REMOVE)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.ADMIN_LAST)
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.OWNER_PROTECTED)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  remove(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<void> {
    return this.team.removeAdmin(admin.id, id);
  }
}

/** The invitation link (M5.2): inspect (public), accept (signed in), sign up through it. */
@ApiTags('auth')
@Controller('auth/invites')
export class InvitesController {
  constructor(
    private readonly team: TeamService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post('inspect')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, inviteInfoSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.INVITE_INVALID)
  inspect(
    @ZodBody(inviteTokenRequestSchema) body: z.output<typeof inviteTokenRequestSchema>,
  ): Promise<InviteInfo> {
    return this.team.inspect(body.token);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @Auth()
  @ApiZodResponse(HttpStatus.OK, userProfileSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.INVITE_INVALID)
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.INVITE_EMAIL_MISMATCH)
  accept(
    @CurrentUser() user: AuthUser,
    @ZodBody(inviteTokenRequestSchema) body: z.output<typeof inviteTokenRequestSchema>,
  ): Promise<UserProfile> {
    return this.team.accept(user.id, body.token);
  }

  @Post('register')
  @ApiZodResponse(HttpStatus.CREATED, authResponseSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.INVITE_INVALID, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN)
  async register(
    @ZodBody(inviteRegisterRequestSchema) body: z.output<typeof inviteRegisterRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const result = await this.team.registerByInvite(
      body,
      req.get('user-agent')?.slice(0, 300) ?? null,
    );
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, {
      NODE_ENV: this.config.get('NODE_ENV', { infer: true }),
      WEB_PROXY_PATH: this.config.get('WEB_PROXY_PATH', { infer: true }),
    });
    return result.body;
  }
}
