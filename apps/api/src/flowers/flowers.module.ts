import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminFlowersController } from './admin-flowers.controller';
import { Flower, FlowerSchema } from './flower.schema';
import { FlowersService } from './flowers.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Flower.name, schema: FlowerSchema }])],
  controllers: [AdminFlowersController],
  providers: [FlowersService],
  exports: [FlowersService, MongooseModule],
})
export class FlowersModule {}
