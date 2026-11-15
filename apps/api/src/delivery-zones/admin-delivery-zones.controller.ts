import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createDeliveryZoneRequestSchema,
  type DeliveryZone,
  deliveryZoneSchema,
  ErrorCode,
  updateDeliveryZoneRequestSchema,
} from '@bloom-builder/shared';
import { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import { DeliveryZonesService } from './delivery-zones.service';

@ApiTags('admin/delivery-zones')
@Auth('admin')
@Controller('admin/delivery-zones')
export class AdminDeliveryZonesController {
  constructor(private readonly zones: DeliveryZonesService) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, z.array(deliveryZoneSchema))
  list(): Promise<DeliveryZone[]> {
    return this.zones.list();
  }

  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, deliveryZoneSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(@Param('id', ParseObjectIdPipe) id: string): Promise<DeliveryZone> {
    return this.zones.get(id);
  }

  @Post()
  @ApiZodResponse(HttpStatus.CREATED, deliveryZoneSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.DELIVERY_ZONE_EXISTS)
  create(
    @ZodBody(createDeliveryZoneRequestSchema)
    body: z.output<typeof createDeliveryZoneRequestSchema>,
  ): Promise<DeliveryZone> {
    return this.zones.create(body);
  }

  @Patch(':id')
  @ApiZodResponse(HttpStatus.OK, deliveryZoneSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updateDeliveryZoneRequestSchema)
    body: z.output<typeof updateDeliveryZoneRequestSchema>,
  ): Promise<DeliveryZone> {
    return this.zones.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  async remove(@Param('id', ParseObjectIdPipe) id: string): Promise<void> {
    await this.zones.remove(id);
  }
}
