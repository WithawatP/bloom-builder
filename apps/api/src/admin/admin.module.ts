import { Module } from '@nestjs/common';
import { FlowersModule } from '../flowers/flowers.module';
import { OptionsModule } from '../options/options.module';
import { OrdersModule } from '../orders/orders.module';
import { PresetsModule } from '../presets/presets.module';
import { SnapshotsModule } from '../snapshots/snapshots.module';
import { StockModule } from '../stock/stock.module';
import { UsersModule } from '../users/users.module';
import {
  AdminCustomersController,
  AdminDashboardController,
  AdminOrdersController,
  AdminPresetsController,
} from './admin.controllers';
import { AdminCustomersService } from './admin-customers.service';
import { AdminOrdersService } from './admin-orders.service';
import { AdminPresetsService } from './admin-presets.service';
import { DashboardService } from './dashboard.service';

/**
 * Back office (M5, docs/SPEC.md §8–§9): dashboard, orders, customers, presets. Catalog CRUD
 * (flowers, lots, options, delivery zones) stays in its own modules. Every route is @Auth('admin').
 */
@Module({
  imports: [
    OrdersModule,
    UsersModule,
    FlowersModule,
    OptionsModule,
    StockModule,
    PresetsModule,
    SnapshotsModule,
  ],
  controllers: [
    AdminDashboardController,
    AdminOrdersController,
    AdminCustomersController,
    AdminPresetsController,
  ],
  providers: [AdminOrdersService, AdminCustomersService, AdminPresetsService, DashboardService],
})
export class AdminModule {}
