import type { ConfigService } from '@nestjs/config';
import { ErrorCode, type RateLimitRule } from '@bloom-builder/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection } from 'mongoose';
import { ApiException } from '../common/api-exception';
import type { Env } from '../config/env';
import { RATE_LIMIT_COLLECTION, RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  const config = (enabled: boolean) =>
    ({ get: () => enabled }) as unknown as ConfigService<Env, true>;
  const rule: RateLimitRule = { limit: 3, windowSeconds: 60 };
  const t0 = new Date('2026-11-24T10:00:00Z');
  const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    connection = await mongoose.createConnection(replSet.getUri('rate_test')).asPromise();
  });
  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('counts per subject, blocks over the limit with the wait, and starts again after the window', async () => {
    const limits = new RateLimitService(connection, config(true));
    const check = { name: 'login:ip', subject: '10.0.0.1', rule };
    expect((await limits.hit(check, at(0))).allowed).toBe(true);
    expect((await limits.hit(check, at(10))).allowed).toBe(true);
    expect((await limits.hit(check, at(20))).allowed).toBe(true);
    const blocked = await limits.hit(check, at(30));
    expect(blocked).toEqual({ allowed: false, count: 4, retryAfterSeconds: 30 });
    // Another subject has its own counter.
    expect((await limits.hit({ ...check, subject: '10.0.0.2' }, at(30))).allowed).toBe(true);
    // The window was anchored at the first hit (t0): at +60 s it starts again.
    expect(await limits.hit(check, at(60))).toEqual({
      allowed: true,
      count: 1,
      retryAfterSeconds: 60,
    });
  });

  it('consume() throws 429 RATE_LIMITED with the longest wait; a cooldown of 1 per minute', async () => {
    const limits = new RateLimitService(connection, config(true));
    const checks = [
      { name: 'email:cooldown', subject: 'a@example.com', rule: { limit: 1, windowSeconds: 60 } },
      { name: 'email:addr', subject: 'a@example.com', rule: { limit: 5, windowSeconds: 3600 } },
    ];
    await limits.consume(checks, at(0));
    const err = await limits.consume(checks, at(15)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiException);
    expect((err as ApiException).getStatus()).toBe(429);
    expect((err as ApiException).getResponse()).toMatchObject({
      code: ErrorCode.RATE_LIMITED,
      details: { retryAfterSeconds: 45 },
    });
    await limits.consume(checks, at(61)); // the minute passed
  });

  it('is atomic under concurrency and does nothing when switched off', async () => {
    const limits = new RateLimitService(connection, config(true));
    const check = { name: 'burst', subject: 'x', rule: { limit: 5, windowSeconds: 60 } };
    const results = await Promise.all(Array.from({ length: 20 }, () => limits.hit(check, at(0))));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );

    const off = new RateLimitService(connection, config(false));
    await off.consume([check], at(0)); // over the limit, but off
    const ttl = (await connection.collection(RATE_LIMIT_COLLECTION).listIndexes().toArray()).find(
      (i) => i.key.resetAt === 1,
    );
    expect(ttl?.expireAfterSeconds).toBe(0);
  });
});
