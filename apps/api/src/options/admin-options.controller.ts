import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createOptionRequestSchema,
  ErrorCode,
  listOptionsQuerySchema,
  type Option,
  optionSchema,
  reorderOptionsRequestSchema,
  updateOptionRequestSchema,
} from '@bloom-builder/shared';
import { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody, ZodQuery } from '../common/zod-openapi';
import { OptionsService } from './options.service';

@ApiTags('admin/options')
@Auth('admin')
@Controller('admin/options')
export class AdminOptionsController {
  constructor(private readonly options: OptionsService) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, z.array(optionSchema))
  list(
    @ZodQuery(listOptionsQuerySchema) query: z.output<typeof listOptionsQuerySchema>,
  ): Promise<Option[]> {
    return this.options.list(query.type);
  }

  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, optionSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(@Param('id', ParseObjectIdPipe) id: string): Promise<Option> {
    return this.options.get(id);
  }

  @Post()
  @ApiZodResponse(HttpStatus.CREATED, optionSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  create(
    @ZodBody(createOptionRequestSchema) body: z.output<typeof createOptionRequestSchema>,
  ): Promise<Option> {
    return this.options.create(body);
  }

  /** Every option of a type in its new order (sortOrder = position). */
  @Post('reorder')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, z.array(optionSchema))
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.OPTION_REORDER_MISMATCH,
  )
  reorder(
    @ZodBody(reorderOptionsRequestSchema) body: z.output<typeof reorderOptionsRequestSchema>,
  ): Promise<Option[]> {
    return this.options.reorder(body);
  }

  @Patch(':id')
  @ApiZodResponse(HttpStatus.OK, optionSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updateOptionRequestSchema) body: z.output<typeof updateOptionRequestSchema>,
  ): Promise<Option> {
    return this.options.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  async remove(@Param('id', ParseObjectIdPipe) id: string): Promise<void> {
    await this.options.remove(id);
  }
}
