import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection, ConnectionStates } from 'mongoose';
import type { Env } from '../config/env';

const RETRY_DELAY_MS = 5_000;

/**
 * The MongoDB driver only auto-reconnects after a connection has been established once.
 * If the api starts while MongoDB is down (e.g. docker not up yet), this retries the
 * initial connection until it succeeds.
 */
@Injectable()
export class MongoReconnectService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('MongoDB');
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    this.connection.on('connected', () => this.logger.log('connected'));
    this.connection.on('disconnected', () => this.logger.warn('disconnected'));
    // Without a listener, connection errors would surface as unhandled 'error' events.
    this.connection.on('error', (err: Error) => this.logger.warn(err.message));

    void this.connection.asPromise().catch(() => this.scheduleRetry());
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private scheduleRetry(): void {
    if (this.stopped || this.timer) return;
    this.logger.warn(`initial connection failed, retrying every ${RETRY_DELAY_MS / 1000}s`);
    this.timer = setTimeout(() => void this.retry(), RETRY_DELAY_MS);
  }

  private async retry(): Promise<void> {
    this.timer = undefined;
    if (this.stopped || this.connection.readyState !== ConnectionStates.disconnected) return;
    try {
      await this.connection.openUri(this.config.get('MONGODB_URI', { infer: true }));
    } catch {
      this.scheduleRetry();
    }
  }
}
