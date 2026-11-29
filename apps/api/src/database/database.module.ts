import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import type { Env } from '../config/env';
import { MongoReconnectService } from './mongo-reconnect.service';

export const MONGO_SERVER_SELECTION_TIMEOUT_MS = 5_000;
/**
 * Per api instance. On Vercel every function instance has its own pool (kept across invocations,
 * src/serverless.ts), so a small pool keeps many instances under the Atlas connection limit
 * (M0: 500).
 */
export const MONGO_MAX_POOL_SIZE = 10;

@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        serverSelectionTimeoutMS: MONGO_SERVER_SELECTION_TIMEOUT_MS,
        maxPoolSize: MONGO_MAX_POOL_SIZE,
        // Idle sockets of a sleeping function instance are closed instead of piling up on Atlas.
        maxIdleTimeMS: 60_000,
        // Boot even when MongoDB is down so /health can report it; MongoReconnectService
        // keeps retrying the initial connection in the background.
        lazyConnection: true,
      }),
    }),
  ],
  providers: [MongoReconnectService],
})
export class DatabaseModule {}
