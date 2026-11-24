import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Flower, FlowerSchema } from './flower.schema';
import { FlowersService } from './flowers.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Flower.name, schema: FlowerSchema }])],
  providers: [FlowersService],
  exports: [FlowersService, MongooseModule],
})
export class FlowersModule {}
