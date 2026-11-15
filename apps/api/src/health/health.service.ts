import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ErrorCode, type HealthDownDetails, type HealthResponse } from '@bloom-builder/shared';
import { type Connection, ConnectionStates } from 'mongoose';
import { ApiException } from '../common/api-exception';

const PROBE_TIMEOUT_MS = 2_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`MongoDB did not respond within ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

@Injectable()
export class HealthService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async check(): Promise<HealthResponse> {
    const db = this.connection.db;
    if (this.connection.readyState !== ConnectionStates.connected || !db) {
      throw this.down(`connection state: ${ConnectionStates[this.connection.readyState]}`);
    }

    const started = performance.now();
    let hello: { setName?: string };
    try {
      hello = await withTimeout(db.admin().command({ hello: 1 }), PROBE_TIMEOUT_MS);
    } catch (err) {
      throw this.down(err instanceof Error ? err.message : String(err));
    }

    return {
      status: 'ok',
      mongo: {
        status: 'up',
        replicaSet: hello.setName ?? null,
        latencyMs: Math.round(performance.now() - started),
      },
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  private down(reason: string): ApiException {
    const details: HealthDownDetails = {
      mongo: { status: 'down', reason },
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
    return new ApiException(
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.DB_UNAVAILABLE,
      'MongoDB is unavailable',
      details,
    );
  }
}
