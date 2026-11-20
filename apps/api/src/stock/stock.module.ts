import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FlowersModule } from '../flowers/flowers.module';
import { AdminStockLotsController } from './admin-stock-lots.controller';
import { SellableStockService } from './sellable-stock.service';
import { StockAllocator } from './stock-allocator';
import { StockLot, StockLotSchema } from './stock-lot.schema';
import { StockLotsService } from './stock-lots.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: StockLot.name, schema: StockLotSchema }]),
    FlowersModule,
  ],
  controllers: [AdminStockLotsController],
  providers: [StockLotsService, SellableStockService, StockAllocator],
  exports: [SellableStockService, StockAllocator, MongooseModule],
})
export class StockModule {}
