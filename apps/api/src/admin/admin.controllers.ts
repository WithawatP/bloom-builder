import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type AdminCustomer,
  type AdminCustomerPage,
  adminCustomerListQuerySchema,
  adminCustomerPageSchema,
  adminCustomerSchema,
  type DeleteCustomerResponse,
  deleteCustomerResponseSchema,
  type AdminOrder,
  type AdminOrderPage,
  adminOrderListQuerySchema,
  adminOrderPageSchema,
  adminOrderSchema,
  type AdminPreset,
  type AdminPresetPage,
  adminPresetListQuerySchema,
  adminPresetPageSchema,
  adminPresetSchema,
  type Dashboard,
  dashboardSchema,
  ErrorCode,
  markOrderRefundedRequestSchema,
  revertOrderStatusRequestSchema,
  updateAdminPresetRequestSchema,
  updateCustomerRequestSchema,
  updateOrderStatusRequestSchema,
} from '@bloom-builder/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody, ZodQuery } from '../common/zod-openapi';
import { snapshotUrls } from '../orders/order.mapper';
import { SNAPSHOT_STORAGE, type SnapshotStorage } from '../snapshots/snapshot-storage';
import { AdminCustomersService } from './admin-customers.service';
import { AdminOrdersService } from './admin-orders.service';
import { AdminPresetsService } from './admin-presets.service';
import { DashboardService } from './dashboard.service';

@ApiTags('admin/dashboard')
@Auth('admin')
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    @Inject(SNAPSHOT_STORAGE) private readonly snapshots: SnapshotStorage,
  ) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, dashboardSchema)
  get(@Req() req: Request): Promise<Dashboard> {
    return this.dashboard.get(snapshotUrls(this.snapshots, req));
  }
}

@ApiTags('admin/orders')
@Auth('admin')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orders: AdminOrdersService,
    @Inject(SNAPSHOT_STORAGE) private readonly snapshots: SnapshotStorage,
  ) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, adminOrderPageSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  list(
    @ZodQuery(adminOrderListQuerySchema) query: z.output<typeof adminOrderListQuerySchema>,
    @Req() req: Request,
  ): Promise<AdminOrderPage> {
    return this.orders.list(query, snapshotUrls(this.snapshots, req));
  }

  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, adminOrderSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(@Param('id', ParseObjectIdPipe) id: string, @Req() req: Request): Promise<AdminOrder> {
    return this.orders.get(id, snapshotUrls(this.snapshots, req));
  }

  /** One step forward (paid → preparing → out_for_delivery → delivered), or cancel. */
  @Patch(':id/status')
  @ApiZodResponse(HttpStatus.OK, adminOrderSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.ORDER_TRANSITION_INVALID,
  )
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.ORDER_STATUS_CONFLICT)
  updateStatus(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updateOrderStatusRequestSchema) body: z.output<typeof updateOrderStatusRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminOrder> {
    return this.orders.updateStatus(id, body, admin.id, snapshotUrls(this.snapshots, req));
  }

  /** "แก้ไขสถานะ": one step back with a reason (never to pending_payment, never out of cancelled/expired). */
  @Patch(':id/revert')
  @ApiZodResponse(HttpStatus.OK, adminOrderSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.ORDER_TRANSITION_INVALID,
  )
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.ORDER_STATUS_CONFLICT)
  revertStatus(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(revertOrderStatusRequestSchema) body: z.output<typeof revertOrderStatusRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminOrder> {
    return this.orders.revertStatus(id, body, admin.id, snapshotUrls(this.snapshots, req));
  }

  /** The money was given back by hand. */
  @Patch(':id/refund')
  @ApiZodResponse(HttpStatus.OK, adminOrderSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.ORDER_REFUND_NOT_REQUIRED)
  markRefunded(
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(markOrderRefundedRequestSchema) _body: z.output<typeof markOrderRefundedRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminOrder> {
    return this.orders.markRefunded(id, snapshotUrls(this.snapshots, req));
  }
}

@ApiTags('admin/customers')
@Auth('admin')
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(
    private readonly customers: AdminCustomersService,
    @Inject(SNAPSHOT_STORAGE) private readonly snapshots: SnapshotStorage,
  ) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, adminCustomerPageSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  list(
    @ZodQuery(adminCustomerListQuerySchema) query: z.output<typeof adminCustomerListQuerySchema>,
  ): Promise<AdminCustomerPage> {
    return this.customers.list(query);
  }

  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, adminCustomerSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  get(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Req() req: Request,
  ): Promise<AdminCustomer> {
    return this.customers.get(id, snapshotUrls(this.snapshots, req), admin.id);
  }

  /** Edit name/phone, disable (signs the account out everywhere) or enable. */
  @Patch(':id')
  @ApiZodResponse(HttpStatus.OK, adminCustomerSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.ADMIN_SELF_DISABLE,
  )
  @ApiErrorResponse(HttpStatus.FORBIDDEN, ErrorCode.OWNER_PROTECTED)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updateCustomerRequestSchema) body: z.output<typeof updateCustomerRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminCustomer> {
    return this.customers.update(id, body, admin.id, snapshotUrls(this.snapshots, req));
  }

  /** Owner only: deletes the account and its personal data; orders stay (M5.2). */
  @Delete(':id')
  @ApiZodResponse(HttpStatus.OK, deleteCustomerResponseSchema)
  @ApiErrorResponse(
    HttpStatus.FORBIDDEN,
    ErrorCode.OWNER_ONLY,
    ErrorCode.OWNER_PROTECTED,
    ErrorCode.ACCOUNT_IS_ADMIN,
  )
  @ApiErrorResponse(HttpStatus.CONFLICT, ErrorCode.ACCOUNT_HAS_OPEN_ORDERS)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  delete(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<DeleteCustomerResponse> {
    return this.customers.delete(id, admin.id);
  }
}

@ApiTags('admin/presets')
@Auth('admin')
@Controller('admin/presets')
export class AdminPresetsController {
  constructor(private readonly presets: AdminPresetsService) {}

  @Get()
  @ApiZodResponse(HttpStatus.OK, adminPresetPageSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  list(
    @ZodQuery(adminPresetListQuerySchema) query: z.output<typeof adminPresetListQuerySchema>,
  ): Promise<AdminPresetPage> {
    return this.presets.list(query);
  }

  @Patch(':id')
  @ApiZodResponse(HttpStatus.OK, adminPresetSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  rename(
    @Param('id', ParseObjectIdPipe) id: string,
    @ZodBody(updateAdminPresetRequestSchema) body: z.output<typeof updateAdminPresetRequestSchema>,
  ): Promise<AdminPreset> {
    return this.presets.rename(id, body.name);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  async remove(@Param('id', ParseObjectIdPipe) id: string): Promise<void> {
    await this.presets.remove(id);
  }
}
