import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminOptionsController } from './admin-options.controller';
import { Option, OptionSchema } from './option.schema';
import { OptionsService } from './options.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Option.name, schema: OptionSchema }])],
  controllers: [AdminOptionsController],
  providers: [OptionsService],
  exports: [MongooseModule],
})
export class OptionsModule {}
