import {
  type DynamicModule,
  type INestApplicationContext,
  type LogLevel,
  Module,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { validateDatabaseEnv } from '../config/env';
import { DatabaseModule } from '../database/database.module';
import { DeliveryZone, DeliveryZoneSchema } from '../delivery-zones/delivery-zone.schema';
import { Flower, FlowerSchema } from '../flowers/flower.schema';
import { Option, OptionSchema } from '../options/option.schema';
import { Order, OrderSchema } from '../orders/order.schema';
import { StockAllocator } from '../stock/stock-allocator';
import { StockLot, StockLotSchema } from '../stock/stock-lot.schema';
import { PasswordService } from '../users/password.service';
import { User, UserSchema } from '../users/user.schema';
import { API_ENV_FILE } from './seed-env';

/**
 * What the seed (and its demo orders) use: the database, its models, password hashing and the
 * FIFO allocator. Not AppModule, which needs the email and owner settings of a running api (#6):
 * a fresh clone seeds with MONGODB_URI and SEED_* alone.
 */
@Module({})
export class SeedModule {
  static forRoot(envFilePath: string = API_ENV_FILE): DynamicModule {
    return {
      module: SeedModule,
      imports: [
        ConfigModule.forRoot({ isGlobal: true, envFilePath, validate: validateDatabaseEnv }),
        DatabaseModule,
        MongooseModule.forFeature([
          { name: Flower.name, schema: FlowerSchema },
          { name: StockLot.name, schema: StockLotSchema },
          { name: Option.name, schema: OptionSchema },
          { name: DeliveryZone.name, schema: DeliveryZoneSchema },
          { name: User.name, schema: UserSchema },
          { name: Order.name, schema: OrderSchema },
        ]),
      ],
      providers: [PasswordService, StockAllocator],
    };
  }
}

export function createSeedContext(
  envFilePath?: string,
  logger: LogLevel[] = ['error', 'warn', 'log'],
): Promise<INestApplicationContext> {
  return NestFactory.createApplicationContext(SeedModule.forRoot(envFilePath), { logger });
}
