import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type Address,
  addressListSchema,
  addressSchema,
  createAddressRequestSchema,
  ErrorCode,
  updateAddressRequestSchema,
} from '@bloom-builder/shared';
import type { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import { AddressesService } from './addresses.service';

/** Every mutation returns the whole list, because the default can move to another address. */
@ApiTags('me/addresses')
@Auth()
@Controller('me/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, addressListSchema)
  list(@CurrentUser() user: AuthUser): Promise<Address[]> {
    return this.addresses.list(user.id);
  }

  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, addressSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(@CurrentUser() user: AuthUser, @Param('id', ParseObjectIdPipe) id: string): Promise<Address> {
    return this.addresses.get(user.id, id);
  }

  @Post()
  @ApiZodResponse(HttpStatus.CREATED, addressListSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.ADDRESS_PROVINCE_NOT_SERVED,
  )
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.ADDRESS_LIMIT_REACHED)
  create(
    @CurrentUser() user: AuthUser,
    @ZodBody(createAddressRequestSchema) body: z.output<typeof createAddressRequestSchema>,
  ): Promise<Address[]> {
    return this.addresses.create(user.id, body);
  }

  @Patch(':id')
  @ApiZodResponse(HttpStatus.OK, addressListSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.ADDRESS_PROVINCE_NOT_SERVED,
  )
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updateAddressRequestSchema) body: z.output<typeof updateAddressRequestSchema>,
  ): Promise<Address[]> {
    return this.addresses.update(user.id, id, body);
  }

  /** Deleting the default moves the default to the oldest remaining address. */
  @Delete(':id')
  @ApiZodResponse(HttpStatus.OK, addressListSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<Address[]> {
    return this.addresses.remove(user.id, id);
  }

  @Post(':id/default')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, addressListSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  setDefault(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<Address[]> {
    return this.addresses.setDefault(user.id, id);
  }
}
