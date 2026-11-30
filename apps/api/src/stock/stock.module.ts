import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminFlowersController } from '../flowers/admin-flowers.controller';
import { FlowersModule } from '../flowers/flowers.module';
import { FlowerStockService } from './flower-stock.service';
import { UsersModule } from '../users/users.module';
import { AdminStockLotsController } from './admin-stock-lots.controller';
import { ReservationReleaseGate } from './reservation-release.gate';
import { SellableStockService } from './sellable-stock.service';
import { StockAllocator } from './stock-allocator';
import { StockLot, StockLotSchema } from './stock-lot.schema';
import { StockLotsService } from './stock-lots.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: StockLot.name, schema: StockLotSchema }]),
    FlowersModule,
    UsersModule,
  ],
  controllers: [AdminFlowersController, AdminStockLotsController],
  providers: [
    StockLotsService,
    SellableStockService,
    StockAllocator,
    FlowerStockService,
    ReservationReleaseGate,
  ],
  exports: [
    SellableStockService,
    StockAllocator,
    FlowerStockService,
    ReservationReleaseGate,
    MongooseModule,
  ],
})
export class StockModule {}
