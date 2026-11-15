import { Controller, Get, HttpCode, HttpStatus, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  changePasswordRequestSchema,
  ErrorCode,
  updateMeRequestSchema,
  type UserProfile,
  userProfileSchema,
} from '@bloom-builder/shared';
import type { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import { UsersService } from './users.service';

@ApiTags('me')
@Auth()
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, userProfileSchema)
  getMe(@CurrentUser() user: AuthUser): Promise<UserProfile> {
    return this.users.getProfile(user.id);
  }

  @Patch()
  @ApiZodResponse(HttpStatus.OK, userProfileSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  updateMe(
    @CurrentUser() user: AuthUser,
    @ZodBody(updateMeRequestSchema) body: z.output<typeof updateMeRequestSchema>,
  ): Promise<UserProfile> {
    return this.users.updateProfile(user.id, body);
  }

  /** Other sessions are signed out; this one stays valid. */
  @Patch('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.AUTH_CURRENT_PASSWORD_INCORRECT,
  )
  async changePassword(
    @CurrentUser() user: AuthUser,
    @ZodBody(changePasswordRequestSchema) body: z.output<typeof changePasswordRequestSchema>,
  ): Promise<void> {
    await this.users.changePassword(user.id, user.sessionId, body);
  }
}
