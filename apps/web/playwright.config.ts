import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { E2E_API_PORT, E2E_API_URL, E2E_WEB_URL, e2eMongoUri, seedAdmin } from './e2e/e2e-env';

// End-to-end flows: `pnpm --filter web e2e`. Data goes to a test database, never the dev one
// (e2e/e2e-env.ts): Playwright seeds it and starts its own api on :4200, and specs import `test`
// from e2e/fixtures.ts, which reroutes the browser's api calls there. The web dev server on :3000
// is reused when it is already running. Each run registers fresh customers in the test database.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts', // e2e/*.test.ts are vitest unit tests
  globalSetup: './e2e/global-setup.ts',
  // Outside the repo: `next dev` (Turbopack) watches the whole workspace, and every test writes a
  // trace — inside it, each write set off a rebuild that could remount the page under test (#5).
  outputDir: join(tmpdir(), 'bloom-builder-e2e'),
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // Two workers (M5.3): with four (half of this machine's cores) the dev server and the browsers
  // compete for the CPU, and a late font swap could still move text while hero-cls measures it.
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: E2E_WEB_URL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      // Seed (idempotent; demo orders for the back office once per database), top every seed
      // flower up to 30 stems (e2e/lanes.ts), then serve. ts-node rather than `nest start`, which
      // would overwrite the dist/ of a running `pnpm dev`.
      command:
        'pnpm exec ts-node --transpile-only src/seed/main.ts --demo-orders && pnpm exec ts-node --transpile-only src/scripts/restock.main.ts && pnpm exec ts-node --transpile-only src/main.ts',
      cwd: '../api',
      url: `${E2E_API_URL}/health`,
      env: {
        MONGODB_URI: e2eMongoUri(),
        PORT: String(E2E_API_PORT),
        WEB_ORIGIN: E2E_WEB_URL,
        // M5.2: NODE_ENV=test keeps emails in memory (GET /dev/outbox) instead of Brevo; every run
        // signs up many accounts from one address, so the abuse limits are off (the api e2e tests
        // cover them).
        NODE_ENV: 'test',
        RATE_LIMITS: 'off',
        OWNER_EMAIL: seedAdmin().email,
        // Every checkout writes a bouquet snapshot; inside the workspace each one set off a dev
        // server rebuild under the running tests (#5).
        SNAPSHOT_DIR: join(tmpdir(), 'bloom-builder-e2e-snapshots'),
      },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: 'pnpm exec next dev --port 3000',
      url: E2E_WEB_URL,
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
