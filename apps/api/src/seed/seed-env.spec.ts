import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { validateEnv } from '../config/env';
import { readSeedEnv } from './seed';
import { API_ENV_FILE, seedEnvSource } from './seed-env';

const ENV_FILE_BODY = [
  '# a comment',
  'MONGODB_URI=mongodb+srv://user:pass@cluster0.example.mongodb.net/bloom_builder_dev',
  'SEED_ADMIN_EMAIL=admin@example.com',
  'SEED_ADMIN_PASSWORD="admin-password-1"',
  'SEED_CUSTOMER_EMAIL=demo@example.com',
  'SEED_CUSTOMER_PASSWORD=demo-password-1',
  '',
].join('\n');

const SEED_KEYS = [
  'SEED_ADMIN_EMAIL',
  'SEED_ADMIN_PASSWORD',
  'SEED_CUSTOMER_EMAIL',
  'SEED_CUSTOMER_PASSWORD',
] as const;

describe('seed environment', () => {
  let dir: string;
  let envFile: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'seed-env-'));
    envFile = join(dir, '.env');
    writeFileSync(envFile, ENV_FILE_BODY);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reads SEED_* from the .env file', () => {
    expect(readSeedEnv(seedEnvSource(envFile, {}))).toEqual({
      SEED_ADMIN_EMAIL: 'admin@example.com',
      SEED_ADMIN_PASSWORD: 'admin-password-1',
      SEED_CUSTOMER_EMAIL: 'demo@example.com',
      SEED_CUSTOMER_PASSWORD: 'demo-password-1',
    });
  });

  it('lets a variable set in the shell override the file', () => {
    const env = readSeedEnv(seedEnvSource(envFile, { SEED_ADMIN_EMAIL: 'shell@example.com' }));
    expect(env.SEED_ADMIN_EMAIL).toBe('shell@example.com');
    expect(env.SEED_CUSTOMER_EMAIL).toBe('demo@example.com');
  });

  it('falls back to the shell environment when there is no .env file', () => {
    const source = seedEnvSource(join(dir, 'missing.env'), { SEED_ADMIN_EMAIL: 'a@example.com' });
    expect(source.SEED_ADMIN_EMAIL).toBe('a@example.com');
    expect(() => readSeedEnv(source)).toThrow(/SEED_ADMIN_PASSWORD/);
  });

  it('defaults to apps/api/.env', () => {
    expect(API_ENV_FILE).toBe(resolve(__dirname, '..', '..', '.env'));
  });

  // The bug this guards against: AppModule's ConfigModule (with validateEnv) writes back to
  // process.env only the keys validateEnv returns, so the seed must not read SEED_* from there.
  it('still finds SEED_* after ConfigModule has dropped them from process.env', async () => {
    const saved = { ...process.env };
    for (const key of [...SEED_KEYS, 'MONGODB_URI']) delete process.env[key];
    try {
      const moduleRef = await Test.createTestingModule({
        imports: [ConfigModule.forRoot({ envFilePath: envFile, validate: validateEnv })],
      }).compile();
      expect(process.env.MONGODB_URI).toContain('bloom_builder_dev');
      for (const key of SEED_KEYS) expect(process.env[key]).toBeUndefined();

      expect(readSeedEnv(seedEnvSource(envFile)).SEED_ADMIN_EMAIL).toBe('admin@example.com');
      await moduleRef.close();
    } finally {
      process.env = saved;
    }
  });
});
