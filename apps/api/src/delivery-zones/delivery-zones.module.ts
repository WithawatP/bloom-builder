import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminDeliveryZonesController } from './admin-delivery-zones.controller';
import { DeliveryZone, DeliveryZoneSchema } from './delivery-zone.schema';
import { DeliveryZonesService } from './delivery-zones.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: DeliveryZone.name, schema: DeliveryZoneSchema }])],
  controllers: [AdminDeliveryZonesController],
  providers: [DeliveryZonesService],
  exports: [MongooseModule],
})
export class DeliveryZonesModule {}
