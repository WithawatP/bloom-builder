import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { ApiError, HealthResponse } from '@bloom-builder/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Connection } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';

describe('GET /health (e2e, in-memory replica set rs0)', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    process.env.MONGODB_URI = replSet.getUri('bloom_builder_test');

    // Imported after MONGODB_URI is set: ConfigModule validates env when the module loads.
    const { AppModule } = await import('../src/app.module.js');
    const { setupApp } = await import('../src/app.setup.js');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    // The connection is lazy (the api boots without MongoDB), so wait for it here.
    await app.get<Connection>(getConnectionToken()).asPromise();
  });

  afterAll(async () => {
    await app?.close();
    await replSet?.stop();
  });

  it('returns 200 with the replica set name while MongoDB is up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    const body = res.body as HealthResponse;

    expect(body.status).toBe('ok');
    expect(body.mongo).toMatchObject({ status: 'up', replicaSet: 'rs0' });
    expect(Number.isInteger(body.mongo.latencyMs)).toBe(true);
    expect(typeof body.timestamp).toBe('string');
  });

  it('allows the configured web origin via CORS', async () => {
    const res = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'http://localhost:3000');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });

  it('returns the shared error shape for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/nope').expect(404);
    expect(res.body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('returns 503 DB_UNAVAILABLE once MongoDB stops', async () => {
    await replSet.stop({ doCleanup: true, force: true });

    const res = await request(app.getHttpServer()).get('/health').expect(503);
    const body = res.body as ApiError;

    expect(body.code).toBe('DB_UNAVAILABLE');
    expect(body.details).toMatchObject({ mongo: { status: 'down' } });
  });
});
