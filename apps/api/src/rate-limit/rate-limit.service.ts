import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { ErrorCode, type RateLimitRule } from '@bloom-builder/shared';
import type { Connection } from 'mongoose';
import { ApiException } from '../common/api-exception';
import type { Env } from '../config/env';

export const RATE_LIMIT_COLLECTION = 'rateLimits';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  /** Seconds until the window resets (≥ 1 when blocked). */
  retryAfterSeconds: number;
}

interface Counter {
  _id: string;
  count: number;
  resetAt: Date;
}

/** One check: a rule applied to one subject (an IP address, an email). */
export interface RateLimitCheck {
  /** e.g. `login:ip`, `email:addr` */
  name: string;
  subject: string;
  rule: RateLimitRule;
}

/**
 * Fixed windows anchored at the first hit, counted in MongoDB (`rateLimits`, a TTL index removes
 * finished windows) so the limits hold across restarts and serverless instances, where an
 * in-memory throttler would reset per instance (M5.2). One atomic pipeline update per check:
 * a window that has passed starts again at 1.
 */
@Injectable()
export class RateLimitService {
  private indexReady: Promise<unknown> | null = null;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get enabled(): boolean {
    return this.config.get('RATE_LIMITS_ENABLED', { infer: true });
  }

  private collection() {
    const col = this.connection.collection<Counter>(RATE_LIMIT_COLLECTION);
    this.indexReady ??= col
      .createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 })
      .catch(() => (this.indexReady = null));
    return col;
  }

  /** Counts one hit; does not throw. */
  async hit(check: RateLimitCheck, now = new Date()): Promise<RateLimitResult> {
    const windowEnd = new Date(now.getTime() + check.rule.windowSeconds * 1000);
    const live = { $gt: ['$resetAt', now] };
    const doc = await this.collection().findOneAndUpdate(
      { _id: `${check.name}:${check.subject}` },
      [
        {
          $set: {
            count: { $cond: [live, { $add: ['$count', 1] }, 1] },
            resetAt: { $cond: [live, '$resetAt', windowEnd] },
          },
        },
      ],
      { upsert: true, returnDocument: 'after' },
    );
    const count = doc?.count ?? 1;
    const resetAt = doc?.resetAt ?? windowEnd;
    return {
      allowed: count <= check.rule.limit,
      count,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000)),
    };
  }

  /**
   * Counts a hit on every check; throws 429 RATE_LIMITED (details.retryAfterSeconds = the longest
   * wait) when any is over its limit. No-op with RATE_LIMITS=off (tests only).
   */
  async consume(checks: RateLimitCheck[], now = new Date()): Promise<void> {
    if (!this.enabled) return;
    const results = await Promise.all(checks.map((check) => this.hit(check, now)));
    const blocked = results.filter((r) => !r.allowed);
    if (blocked.length === 0) return;
    const retryAfterSeconds = Math.max(...blocked.map((r) => r.retryAfterSeconds));
    throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      ErrorCode.RATE_LIMITED,
      `Too many attempts; try again in ${retryAfterSeconds} s`,
      { retryAfterSeconds },
    );
  }
}
