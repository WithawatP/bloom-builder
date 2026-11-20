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
 * If the api starts while MongoDB is down (e.g. Atlas unreachable: network down, IP not on the access list), this retries the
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
    // Initial-connection failures are logged (with their cause) by scheduleRetry instead.
    this.connection.on('error', (err: unknown) => {
      if (this.connection.readyState === ConnectionStates.disconnected) return;
      this.logger.warn(describeError(err));
    });

    void this.connection.asPromise().catch((err: unknown) => this.scheduleRetry(err));
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private scheduleRetry(err: unknown): void {
    if (this.stopped || this.timer) return;
    this.logger.warn(
      `initial connection failed (${describeError(err)}), retrying every ${RETRY_DELAY_MS / 1000}s`,
    );
    this.timer = setTimeout(() => void this.retry(), RETRY_DELAY_MS);
  }

  private async retry(): Promise<void> {
    this.timer = undefined;
    if (this.stopped || this.connection.readyState !== ConnectionStates.disconnected) return;
    try {
      await this.connection.openUri(this.config.get('MONGODB_URI', { infer: true }));
    } catch (err: unknown) {
      this.scheduleRetry(err);
    }
  }
}

/**
 * `name: message` of an error plus its `cause` chain, with connection strings and
 * credentials redacted so the MongoDB URI / password never reach the logs.
 */
export function describeError(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; current !== undefined && current !== null && depth < 3; depth++) {
    if (current instanceof Error) {
      parts.push(`${current.name}: ${redactSecrets(current.message)}`);
      current = current.cause;
    } else {
      parts.push(redactSecrets(String(current)));
      break;
    }
  }
  return parts.length > 0 ? parts.join(' <- caused by ') : 'unknown error';
}

function redactSecrets(text: string): string {
  return (
    text
      // Whole connection strings: mongodb://user:pass@host/db?opts
      .replace(/mongodb(\+srv)?:\/\/\S+/gi, 'mongodb$1://<redacted>')
      // Any leftover user:pass@host fragments
      .replace(/[^\s/:@]+:[^\s/@]+@/g, '<redacted>@')
  );
}
