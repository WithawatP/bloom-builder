import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FlowersModule } from '../flowers/flowers.module';
import { OptionsModule } from '../options/options.module';
import { StockModule } from '../stock/stock.module';
import { Preset, PresetSchema } from './preset.schema';
import { PresetsController } from './presets.controller';
import { PresetsService } from './presets.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Preset.name, schema: PresetSchema }]),
    FlowersModule,
    OptionsModule,
    StockModule,
  ],
  controllers: [PresetsController],
  providers: [PresetsService],
  exports: [PresetsService, MongooseModule],
})
export class PresetsModule {}
