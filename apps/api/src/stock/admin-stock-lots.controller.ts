import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  adjustStockLotRequestSchema,
  createStockLotRequestSchema,
  ErrorCode,
  type StockLot,
  stockLotSchema,
  updateStockLotRequestSchema,
} from '@bloom-builder/shared';
import { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody } from '../common/zod-openapi';
import { StockLotsService } from './stock-lots.service';

@ApiTags('admin/flowers/lots')
@Auth('admin')
@Controller('admin/flowers/:flowerId/lots')
export class AdminStockLotsController {
  constructor(private readonly lots: StockLotsService) {}

  /** Oldest first (FIFO order). */
  @Get()
  @ApiZodResponse(HttpStatus.OK, z.array(stockLotSchema))
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  list(@Param('flowerId', ParseObjectIdPipe) flowerId: string): Promise<StockLot[]> {
    return this.lots.list(flowerId);
  }

  @Get(':lotId')
  @ApiZodResponse(HttpStatus.OK, stockLotSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(
    @Param('flowerId', ParseObjectIdPipe) flowerId: string,
    @Param('lotId', ParseObjectIdPipe) lotId: string,
  ): Promise<StockLot> {
    return this.lots.get(flowerId, lotId);
  }

  @Post()
  @ApiZodResponse(HttpStatus.CREATED, stockLotSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  create(
    @CurrentUser() admin: AuthUser,
    @Param('flowerId', ParseObjectIdPipe) flowerId: string,
    @ZodBody(createStockLotRequestSchema) body: z.output<typeof createStockLotRequestSchema>,
  ): Promise<StockLot> {
    return this.lots.create(flowerId, body, admin.id);
  }

  @Patch(':lotId')
  @ApiZodResponse(HttpStatus.OK, stockLotSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.LOT_QUANTITY_BELOW_USED)
  update(
    @Param('flowerId', ParseObjectIdPipe) flowerId: string,
    @Param('lotId', ParseObjectIdPipe) lotId: string,
    @ZodBody(updateStockLotRequestSchema) body: z.output<typeof updateStockLotRequestSchema>,
  ): Promise<StockLot> {
    return this.lots.update(flowerId, lotId, body);
  }

  /** Write stems off (waste) with a reason. */
  @Post(':lotId/adjustments')
  @ApiZodResponse(HttpStatus.CREATED, stockLotSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.LOT_ADJUST_EXCEEDS_REMAINING)
  adjust(
    @CurrentUser() admin: AuthUser,
    @Param('flowerId', ParseObjectIdPipe) flowerId: string,
    @Param('lotId', ParseObjectIdPipe) lotId: string,
    @ZodBody(adjustStockLotRequestSchema) body: z.output<typeof adjustStockLotRequestSchema>,
  ): Promise<StockLot> {
    return this.lots.adjust(flowerId, lotId, body, admin.id);
  }

  @Delete(':lotId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.LOT_IN_USE)
  async remove(
    @Param('flowerId', ParseObjectIdPipe) flowerId: string,
    @Param('lotId', ParseObjectIdPipe) lotId: string,
  ): Promise<void> {
    await this.lots.remove(flowerId, lotId);
  }
}
