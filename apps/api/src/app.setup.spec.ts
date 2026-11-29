import { Controller, Get, type INestApplication, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { setupApp } from './app.setup';

@Controller('ping')
class PingController {
  @Get()
  ping() {
    return { ok: true };
  }
}

async function appWith(env: Record<string, string>): Promise<INestApplication<App>> {
  @Module({
    imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => env] })],
    controllers: [PingController],
  })
  class TinyModule {}
  const moduleRef = await Test.createTestingModule({ imports: [TinyModule] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({ rawBody: true });
  setupApp(app);
  await app.init();
  return app;
}

describe('setupApp in production (M7)', () => {
  let app: INestApplication<App>;
  beforeAll(async () => {
    app = await appWith({
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://shop.example.com',
      PROXY_SECRET: '',
    });
  });
  afterAll(() => app.close());

  it('does not mount the OpenAPI docs', async () => {
    await request(app.getHttpServer()).get('/docs').expect(404);
    await request(app.getHttpServer()).get('/docs-json').expect(404);
  });

  it('allows CORS with credentials only for WEB_ORIGIN', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/ping')
      .set('Origin', 'https://shop.example.com')
      .expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://shop.example.com');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const other = await request(app.getHttpServer())
      .get('/ping')
      .set('Origin', 'https://evil.example.net')
      .expect(200);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
