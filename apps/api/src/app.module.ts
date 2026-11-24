import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AddressesModule } from './addresses/addresses.module';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { validateEnv } from './config/env';
import { DatabaseModule } from './database/database.module';
import { DeliveryZonesModule } from './delivery-zones/delivery-zones.module';
import { EmailModule } from './email/email.module';
import { FlowersModule } from './flowers/flowers.module';
import { HealthModule } from './health/health.module';
import { OptionsModule } from './options/options.module';
import { OrdersModule } from './orders/orders.module';
import { PresetsModule } from './presets/presets.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { StockModule } from './stock/stock.module';
import { TeamModule } from './team/team.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    HealthModule,
    // Chosen while the module graph is built, before ConfigService exists: NODE_ENV=test (jest,
    // playwright.config.ts) swaps Brevo for the in-memory outbox and adds GET /dev/outbox.
    EmailModule.register(process.env.NODE_ENV),
    RateLimitModule,
    UsersModule,
    AuthModule,
    AddressesModule,
    FlowersModule,
    StockModule,
    OptionsModule,
    DeliveryZonesModule,
    CatalogModule,
    PresetsModule,
    OrdersModule,
    AdminModule,
    TeamModule,
  ],
})
export class AppModule {}
