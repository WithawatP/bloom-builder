import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import type { Env } from '../config/env';
import { MongoReconnectService } from './mongo-reconnect.service';

export const MONGO_SERVER_SELECTION_TIMEOUT_MS = 5_000;

@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        serverSelectionTimeoutMS: MONGO_SERVER_SELECTION_TIMEOUT_MS,
        // Boot even when MongoDB is down so /health can report it; MongoReconnectService
        // keeps retrying the initial connection in the background.
        lazyConnection: true,
      }),
    }),
  ],
  providers: [MongoReconnectService],
})
export class DatabaseModule {}
