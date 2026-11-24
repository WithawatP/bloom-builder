import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  adminFlowerRowSchema,
  type AdminFlowerRow,
  createFlowerRequestSchema,
  ErrorCode,
  type Flower,
  flowerSchema,
  listFlowersQuerySchema,
  updateFlowerRequestSchema,
} from '@bloom-builder/shared';
import { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody, ZodQuery } from '../common/zod-openapi';
import { FlowerStockService } from '../stock/flower-stock.service';
import { FlowersService } from './flowers.service';

// Registered by StockModule (the list needs lot figures; FlowersModule cannot import StockModule).
@ApiTags('admin/flowers')
@Auth('admin')
@Controller('admin/flowers')
export class AdminFlowersController {
  constructor(
    private readonly flowers: FlowersService,
    private readonly stock: FlowerStockService,
  ) {}

  /** Every flower with its stock figures (sellable tomorrow, expiring soon, waste). */
  @Get()
  @ApiZodResponse(HttpStatus.OK, z.array(adminFlowerRowSchema))
  async list(
    @ZodQuery(listFlowersQuerySchema) query: z.output<typeof listFlowersQuerySchema>,
  ): Promise<AdminFlowerRow[]> {
    return this.stock.withStock(await this.flowers.list(query.includeDeleted ?? false));
  }

  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, flowerSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(@Param('id', ParseObjectIdPipe) id: string): Promise<Flower> {
    return this.flowers.get(id);
  }

  @Post()
  @ApiZodResponse(HttpStatus.CREATED, flowerSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.FLOWER_SLUG_TAKEN)
  create(
    @ZodBody(createFlowerRequestSchema) body: z.output<typeof createFlowerRequestSchema>,
  ): Promise<Flower> {
    return this.flowers.create(body);
  }

  @Patch(':id')
  @ApiZodResponse(HttpStatus.OK, flowerSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.FLOWER_SLUG_TAKEN)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updateFlowerRequestSchema) body: z.output<typeof updateFlowerRequestSchema>,
  ): Promise<Flower> {
    return this.flowers.update(id, body);
  }

  /** Soft delete (sets deletedAt). */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  async remove(@Param('id', ParseObjectIdPipe) id: string): Promise<void> {
    await this.flowers.softDelete(id);
  }
}
