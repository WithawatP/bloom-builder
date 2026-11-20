import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import {
  createPresetRequestSchema,
  ErrorCode,
  type Preset,
  presetListSchema,
  presetSchema,
  updatePresetRequestSchema,
} from '@bloom-builder/shared';
import type { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import { PresetsService } from './presets.service';

/** The signed-in customer's saved bouquets (docs/SPEC.md §9). Another user's id is 404. */
@ApiTags('me/presets')
@Auth()
@Controller('me/presets')
export class PresetsController {
  constructor(private readonly presets: PresetsService) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, presetListSchema)
  list(@CurrentUser() user: AuthUser): Promise<Preset[]> {
    return this.presets.list(user.id);
  }

  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, presetSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(@CurrentUser() user: AuthUser, @Param('id', ParseObjectIdPipe) id: string): Promise<Preset> {
    return this.presets.get(user.id, id);
  }

  @Post()
  @ApiZodResponse(HttpStatus.CREATED, presetSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.PRESET_SLOT_TAKEN,
    ErrorCode.PRESET_UNKNOWN_ITEM,
  )
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.PRESET_LIMIT)
  create(
    @CurrentUser() user: AuthUser,
    @ZodBody(createPresetRequestSchema) body: z.output<typeof createPresetRequestSchema>,
  ): Promise<Preset> {
    return this.presets.create(user.id, body);
  }

  /** Rename, or overwrite with the bouquet in the builder (or both). */
  @Patch(':id')
  @ApiZodResponse(HttpStatus.OK, presetSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.PRESET_SLOT_TAKEN,
    ErrorCode.PRESET_UNKNOWN_ITEM,
  )
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updatePresetRequestSchema) body: z.output<typeof updatePresetRequestSchema>,
  ): Promise<Preset> {
    return this.presets.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseObjectIdPipe) id: string): Promise<void> {
    return this.presets.remove(user.id, id);
  }
}
