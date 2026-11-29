// Smoke test of the Vercel function as Vercel runs it (`pnpm --filter api smoke:serverless`; also
// run by `pnpm test` through test/serverless-bundle.e2e-spec.ts).
//
// Local Node allows require() of an ES module; Vercel's runtime does not, so a CommonJS build that
// passes every local test can still answer 500 on Vercel (ERR_REQUIRE_ESM, M7). This builds
// dist/serverless/index.mjs (unless --no-build) and loads api/index.mjs in a child Node with
// --no-experimental-require-module, from an empty folder (no apps/api/.env), then:
//   1. without env: the app must get as far as validating it ("Invalid environment", 500);
//   2. with a complete production env (made-up values, an in-memory MongoDB named *-prod):
//      GET /health twice (200, same app), GET /docs (404), and a badly signed Stripe webhook
//      (400 WEBHOOK_SIGNATURE_INVALID: the raw body reaches the signature check).
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'api', 'index.mjs');
const NO_REQUIRE_ESM = '--no-experimental-require-module';

if (!process.argv.includes('--no-build')) {
  execFileSync(process.execPath, [join(root, 'scripts', 'build-serverless.mjs')], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
if (!existsSync(join(root, 'dist', 'serverless', 'index.mjs'))) {
  console.error('dist/serverless/index.mjs is missing: run `pnpm --filter api build` first');
  process.exit(1);
}
if (!process.allowedNodeEnvironmentFlags.has(NO_REQUIRE_ESM)) {
  console.error(
    `This Node (${process.version}) has no ${NO_REQUIRE_ESM}; the check would prove nothing`,
  );
  process.exit(1);
}

// Runs in the child: serve the function's default export and report each answer as JSON.
const CHILD = `
const { default: handler } = await import(process.env.SMOKE_ENTRY);
const http = await import('node:http');
const server = http.createServer((req, res) => {
  Promise.resolve(handler(req, res)).catch((err) => {
    console.error('SMOKE_BOOT_ERROR ' + (err && err.message ? err.message : String(err)));
    res.statusCode = 500;
    res.end();
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const results = [];
for (const [method, path, body, headers] of JSON.parse(process.env.SMOKE_REQUESTS)) {
  const res = await fetch(base + path, { method, body, headers });
  results.push({ path, status: res.status, body: await res.text() });
}
console.log('SMOKE_RESULT ' + JSON.stringify(results));
process.exit(0);
`;

function runChild(env, requests) {
  const cwd = mkdtempSync(join(tmpdir(), 'bb-serverless-smoke-'));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [NO_REQUIRE_ESM, '--input-type=module', '-e', CHILD], {
      cwd,
      env: {
        PATH: process.env.PATH,
        SYSTEMROOT: process.env.SYSTEMROOT ?? '',
        SMOKE_ENTRY: pathToFileURL(entry).href,
        SMOKE_REQUESTS: JSON.stringify(requests),
        ...env,
      },
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill(), 60_000);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      rmSync(cwd, { recursive: true, force: true });
      const line = output.split('\n').find((l) => l.startsWith('SMOKE_RESULT '));
      resolve({
        code,
        output,
        results: line ? JSON.parse(line.slice('SMOKE_RESULT '.length)) : null,
      });
    });
  });
}

const failures = [];
function expect(ok, message, output) {
  if (!ok) failures.push(`${message}\n--- child output ---\n${output.trim()}\n---`);
}

// 1. No env at all.
{
  const { output, results } = await runChild({}, [['GET', '/health']]);
  expect(!output.includes('ERR_REQUIRE_ESM'), 'loads without require() of an ES module', output);
  // ConfigModule.forRoot validates while the module is evaluated, so the import itself throws
  // (Vercel answers 500 and logs it); a request that gets through must be a 500 too.
  expect(
    output.includes('Invalid environment') && (results === null || results[0]?.status === 500),
    'without env: loads as far as validating it ("Invalid environment")',
    output,
  );
}

// 2. A complete production env with made-up values.
const replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
try {
  const random = (n = 48) => randomBytes(n).toString('base64url');
  const alnum = (n = 24) => randomBytes(n).toString('hex');
  const uri = new URL(replSet.getUri());
  uri.pathname = '/bloom-builder-prod';
  const env = {
    NODE_ENV: 'production',
    VERCEL: '1',
    NODEJS_HELPERS: '0',
    MONGODB_URI: uri.toString(),
    WEB_ORIGIN: 'https://shop.smoke.test',
    WEB_PROXY_PATH: '/api',
    JWT_ACCESS_SECRET: random(),
    JWT_REFRESH_SECRET: random(),
    CRON_SECRET: random(),
    PROXY_SECRET: random(),
    PAYMENT_PROVIDER: 'stripe',
    STRIPE_SECRET_KEY: `sk_test_${alnum()}`,
    STRIPE_WEBHOOK_SECRET: `whsec_${alnum()}`,
    BLOB_READ_WRITE_TOKEN: `vercel_blob_rw_${alnum(8)}_${alnum()}`,
    BREVO_API_KEY: `xkeysib-${alnum()}`,
    EMAIL_FROM: 'shop@smoke.test',
    OWNER_EMAIL: 'owner@smoke.test',
  };
  const { output, results } = await runChild(env, [
    ['GET', '/health'],
    ['GET', '/health'],
    ['GET', '/docs'],
    [
      'POST',
      '/webhooks/stripe',
      '{"id":"evt_smoke"}',
      { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=bad' },
    ],
  ]);
  const [health, again, docs, webhook] = results ?? [];
  expect(
    health?.status === 200,
    `production env: GET /health = 200 (got ${health?.status})`,
    output,
  );
  expect(again?.status === 200, 'production env: second GET /health = 200', output);
  expect(docs?.status === 404, `production env: GET /docs = 404 (got ${docs?.status})`, output);
  expect(
    webhook?.status === 400 && webhook.body.includes('WEBHOOK_SIGNATURE_INVALID'),
    `production env: badly signed webhook = 400 WEBHOOK_SIGNATURE_INVALID (got ${webhook?.status} ${webhook?.body})`,
    output,
  );
} finally {
  await replSet.stop();
}

if (failures.length > 0) {
  console.error(`Serverless smoke test failed (${process.version}, ${NO_REQUIRE_ESM}):\n`);
  console.error(failures.join('\n\n'));
  process.exit(1);
}
console.log(`Serverless smoke test passed (${process.version}, ${NO_REQUIRE_ESM})`);
