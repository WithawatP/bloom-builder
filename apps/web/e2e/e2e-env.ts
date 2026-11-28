import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

// Playwright never touches the dev database. It starts its own api on E2E_API_URL against a test
// database on the same Atlas cluster (the dev database name with "-test" in place of "-dev"; set
// E2E_MONGODB_URI to choose another), and the browser's calls to the dev api are rerouted there
// (see fixtures.ts). The web dev server is shared: it only renders, the data lives in the api.

/** Where the web (`lib/api.ts`) sends api calls — the requests the e2e fixture reroutes. */
export const DEV_API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export const E2E_API_PORT = Number(process.env.E2E_API_PORT ?? 4200);
export const E2E_API_URL = `http://localhost:${E2E_API_PORT}`;
export const E2E_WEB_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

const API_ENV_FILE = join(__dirname, '..', '..', 'api', '.env');

const MONGO_URI = /^(mongodb(?:\+srv)?:\/\/[^/?]+)\/?([^?]*)(\?.*)?$/;

/** The same connection string with another database name. */
export function withDatabase(uri: string, database: string): string {
  const match = MONGO_URI.exec(uri);
  if (!match) throw new Error('MONGODB_URI is not a mongodb:// or mongodb+srv:// URI');
  return `${match[1]}/${database}${match[3] ?? ''}`;
}

export function databaseName(uri: string): string {
  return MONGO_URI.exec(uri)?.[2] ?? '';
}

/** "bloom-builder-dev" → "bloom-builder-test", "bloom_dev" → "bloom_test", "bloom" → "bloom-test". */
export function testDatabaseName(devDatabase: string): string {
  if (devDatabase === '') return 'bloom-builder-test';
  return /[-_]dev$/.test(devDatabase) ? devDatabase.replace(/dev$/, 'test') : `${devDatabase}-test`;
}

/** The test database URI: E2E_MONGODB_URI, or the dev MONGODB_URI pointed at the test database. */
export function e2eMongoUri(): string {
  const devEnv = existsSync(API_ENV_FILE) ? parseEnv(readFileSync(API_ENV_FILE, 'utf8')) : {};
  const devUri = process.env.MONGODB_URI ?? devEnv.MONGODB_URI;
  const uri =
    process.env.E2E_MONGODB_URI ??
    (devUri ? withDatabase(devUri, testDatabaseName(databaseName(devUri))) : undefined);
  if (!uri) throw new Error('Set MONGODB_URI in apps/api/.env (or E2E_MONGODB_URI) for e2e');
  if (devUri && databaseName(uri) === databaseName(devUri)) {
    throw new Error(`e2e would run on the dev database "${databaseName(uri)}"; use another name`);
  }
  return uri;
}

/** The seeded admin (SEED_ADMIN_* in apps/api/.env; the e2e api seeds the test database with it). */
export function seedAdmin(): { email: string; password: string } {
  const devEnv = existsSync(API_ENV_FILE) ? parseEnv(readFileSync(API_ENV_FILE, 'utf8')) : {};
  const email = process.env.SEED_ADMIN_EMAIL ?? devEnv.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD ?? devEnv.SEED_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error('Set SEED_ADMIN_EMAIL/PASSWORD in apps/api/.env for e2e');
  return { email: email.toLowerCase(), password };
}

/**
 * A seeded demo customer with orders (`seed --demo-orders`, which the e2e api runs; password =
 * SEED_CUSTOMER_PASSWORD in apps/api/.env).
 */
export function demoCustomer(): { email: string; password: string } {
  const devEnv = existsSync(API_ENV_FILE) ? parseEnv(readFileSync(API_ENV_FILE, 'utf8')) : {};
  const password = process.env.SEED_CUSTOMER_PASSWORD ?? devEnv.SEED_CUSTOMER_PASSWORD;
  if (!password) throw new Error('Set SEED_CUSTOMER_PASSWORD in apps/api/.env for e2e');
  return { email: 'demo-ploy@bloom-builder.local', password };
}
