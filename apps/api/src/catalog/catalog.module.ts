import { Module } from '@nestjs/common';
import { DeliveryZonesModule } from '../delivery-zones/delivery-zones.module';
import { FlowersModule } from '../flowers/flowers.module';
import { OptionsModule } from '../options/options.module';
import { StockModule } from '../stock/stock.module';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  imports: [FlowersModule, OptionsModule, DeliveryZonesModule, StockModule],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
