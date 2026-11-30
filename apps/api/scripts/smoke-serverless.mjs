// Smoke test of the Vercel function as Vercel runs it (`pnpm --filter api smoke:serverless`; also
// run by `pnpm test` through test/serverless-bundle.e2e-spec.ts).
//
// Two builds already passed every local check and still answered 500 on Vercel: a CommonJS build
// (ERR_REQUIRE_ESM: Vercel's runtime has no require() of ES modules) and an ES module build that
// imported @bloom-builder/shared from packages/shared (Vercel's builder rewrote that file to
// CommonJS; see isWorkspacePackage in build-serverless.mjs). So this rebuilds the function's files
// the way Vercel does, outside the workspace, and runs them there:
//   0. build dist/serverless/index.mjs (unless --no-build);
//   1. trace api/index.mjs with @vercel/nft and the options @vercel/node 34 uses, copy only the
//      traced files (pnpm links kept) to a temporary folder, and apply @vercel/node's
//      ESM → CommonJS rewrite to the files it would rewrite (there must be none);
//   2. run that copy with Node 22 and --no-experimental-require-module, with made-up env values
//      from this script (the copy has no .env; one in the trace fails the test):
//      a. no env: the app loads as far as validating it ("Invalid environment", 500);
//      b. a complete production env (an in-memory MongoDB named *-prod): GET /health twice (200,
//         same app), GET /docs (404), a badly signed Stripe webhook (400
//         WEBHOOK_SIGNATURE_INVALID: the raw body reaches the signature check).
// Node 22: this Node if it is 22, else SERVERLESS_SMOKE_NODE, else `npx -p node@22` (npm cache
// first; downloads once).
import { execFileSync, execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { nodeFileTrace } from '@vercel/nft';
import { transform } from 'esbuild';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'); // apps/api: Vercel's workPath
const repo = join(root, '..', '..'); // Vercel's repoRootPath (the trace base)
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

function findNode22() {
  if (process.versions.node.split('.')[0] === '22') return process.execPath;
  if (process.env.SERVERLESS_SMOKE_NODE) return process.env.SERVERLESS_SMOKE_NODE;
  for (const cacheFlag of ['--offline', '--prefer-offline']) {
    try {
      // A fixed command string (npx is a .cmd script on Windows, which needs a shell).
      return execSync(`npx --yes ${cacheFlag} -p node@22 -- node -p process.execPath`, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      // not in the npm cache yet: try again allowing the download
    }
  }
  console.error('No Node 22 found: set SERVERLESS_SMOKE_NODE to a Node 22 binary');
  process.exit(1);
}
const node = findNode22();
const nodeVersion = execFileSync(node, ['-p', 'process.version'], { encoding: 'utf8' }).trim();
try {
  execFileSync(node, [NO_REQUIRE_ESM, '-e', ''], { stdio: 'ignore' });
} catch {
  console.error(`Node ${nodeVersion} has no ${NO_REQUIRE_ESM}; the check would prove nothing`);
  process.exit(1);
}

/** @vercel/node's walkParentDirs: the first package.json from `start` up to `base`. */
function findPackageJson(start, base) {
  for (let dir = start; ; dir = dirname(dir)) {
    const file = join(dir, 'package.json');
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
    if (dir === base || dirname(dir) === dir) return {};
  }
}

/**
 * The function's files as Vercel deploys them, in a temporary folder outside the workspace.
 * Trace: @vercel/node 34 `compile` → nodeFileTrace(entry, { base: repoRootPath, processCwd:
 * workPath, ts, mixedModules, moduleSyncCatchall }). Rewrite: the same `compile` turns every traced
 * ES module that is not .mjs/.ts and not under node_modules into CommonJS (Babel there, esbuild
 * here: either leaves no import/export), unless the package.json it finds from
 * join(workPath, dirname(path)) says `type: module` — a repo-relative path joined to apps/api.
 */
async function stageLikeVercel() {
  const { fileList, esmFileList } = await nodeFileTrace([entry], {
    base: repo,
    processCwd: root,
    ts: true,
    mixedModules: true,
    moduleSyncCatchall: true,
  });
  const stage = mkdtempSync(join(tmpdir(), 'bb-serverless-fn-'));
  const links = [];
  const envFiles = [];
  for (const rel of fileList) {
    if (basename(rel).startsWith('.env')) envFiles.push(rel);
    const from = join(repo, rel);
    if (lstatSync(from).isSymbolicLink()) {
      links.push(rel);
      continue;
    }
    mkdirSync(dirname(join(stage, rel)), { recursive: true });
    copyFileSync(from, join(stage, rel));
  }
  // pnpm links (node_modules/<name> → node_modules/.pnpm/…), pointing into the copy.
  for (const rel of links) {
    const real = realpathSync(join(repo, rel));
    const to = join(stage, rel);
    mkdirSync(dirname(to), { recursive: true });
    if (statSync(real).isDirectory()) {
      const target = join(stage, relative(repo, real));
      mkdirSync(target, { recursive: true });
      symlinkSync(target, to, 'junction'); // the type only matters on Windows (no admin needed)
    } else {
      copyFileSync(real, to);
    }
  }
  const rewritten = [];
  for (const rel of esmFileList) {
    const path = rel.split('\\').join('/');
    if (/\.(ts|tsx|mts|mjs)$/.test(path) || /^node_modules|\/node_modules\//.test(path)) continue;
    const pkg = findPackageJson(join(root, dirname(rel)), root);
    if (pkg.type === 'module' && path.endsWith('.js')) continue;
    rewritten.push(path);
    const file = join(stage, rel);
    const { code } = await transform(readFileSync(file, 'utf8'), {
      format: 'cjs',
      loader: 'js',
      platform: 'node',
      target: 'node22',
    });
    writeFileSync(file, code);
  }
  return { stage, files: fileList.size, rewritten, envFiles };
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

function runChild(stage, env, requests) {
  return new Promise((resolve, reject) => {
    const child = spawn(node, [NO_REQUIRE_ESM, '--input-type=module', '-e', CHILD], {
      cwd: stage, // like /var/task: the copy, which has no .env
      env: {
        PATH: process.env.PATH,
        SYSTEMROOT: process.env.SYSTEMROOT ?? '',
        SMOKE_ENTRY: pathToFileURL(join(stage, relative(repo, entry))).href,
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
function expect(ok, message, output = '') {
  if (!ok)
    failures.push(output ? `${message}\n--- child output ---\n${output.trim()}\n---` : message);
}

const { stage, files, rewritten, envFiles } = await stageLikeVercel();
try {
  expect(envFiles.length === 0, `the function's files include ${envFiles.join(', ')}`);
  expect(
    rewritten.length === 0,
    `Vercel would rewrite these ES modules to CommonJS: ${rewritten.join(', ')}`,
  );

  // a. No env at all.
  {
    const { output, results } = await runChild(stage, {}, [['GET', '/health']]);
    expect(!output.includes('ERR_REQUIRE_ESM'), 'loads without require() of an ES module', output);
    // ConfigModule.forRoot validates while the module is evaluated, so the import itself throws
    // (Vercel answers 500 and logs it); a request that gets through must be a 500 too.
    expect(
      output.includes('Invalid environment') && (results === null || results[0]?.status === 500),
      'without env: loads as far as validating it ("Invalid environment")',
      output,
    );
  }

  // b. A complete production env with made-up values.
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
    const { output, results } = await runChild(stage, env, [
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
} finally {
  rmSync(stage, { recursive: true, force: true });
}

const where = `Node ${nodeVersion}, ${NO_REQUIRE_ESM}, ${files} traced files`;
if (failures.length > 0) {
  console.error(`Serverless smoke test failed (${where}):\n`);
  console.error(failures.join('\n\n'));
  process.exit(1);
}
console.log(`Serverless smoke test passed (${where})`);
