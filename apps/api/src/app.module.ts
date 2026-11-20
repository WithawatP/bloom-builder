import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AddressesModule } from './addresses/addresses.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { validateEnv } from './config/env';
import { DatabaseModule } from './database/database.module';
import { DeliveryZonesModule } from './delivery-zones/delivery-zones.module';
import { FlowersModule } from './flowers/flowers.module';
import { HealthModule } from './health/health.module';
import { OptionsModule } from './options/options.module';
import { PresetsModule } from './presets/presets.module';
import { StockModule } from './stock/stock.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    DatabaseModule,
    HealthModule,
    UsersModule,
    AuthModule,
    AddressesModule,
    FlowersModule,
    StockModule,
    OptionsModule,
    DeliveryZonesModule,
    CatalogModule,
    PresetsModule,
  ],
})
export class AppModule {}
