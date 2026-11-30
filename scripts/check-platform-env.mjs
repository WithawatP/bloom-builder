// Vercel build step (apps/*/vercel.json): `node scripts/check-platform-env.mjs web#build`.
//
// Vercel lists the project's environment variable names in TURBO_PLATFORM_ENV, and turbo warns about
// every one that does not reach a task's process — for each task in the run, including
// `@bloom-builder/shared#build`, which reads no variable. Silencing it there would mean passing the
// api's secrets into the shared build, so the build command turns turbo's own check off
// (TURBO_PLATFORM_ENV_DISABLED=1) and runs this one instead, for the app task only: each name must
// be declared for that task in turbo.json (`env` / `passThroughEnv`, or the global lists), or be
// in PLATFORM_ONLY below. It prints the same kind of warning and never fails the build.
import { readFileSync } from 'node:fs';

/**
 * Variables Vercel sets on a project that no task reads, so turbo.json does not pass them to any
 * task (nor hash them).
 */
const PLATFORM_ONLY = new Map([
  // Added when a Blob store is connected. The api always passes `token` (BLOB_READ_WRITE_TOKEN),
  // so @vercel/blob never falls back to OIDC + BLOB_STORE_ID; it has no client uploads, so no
  // upload webhook to verify with BLOB_WEBHOOK_PUBLIC_KEY. Both are runtime reads anyway.
  ['BLOB_STORE_ID', 'Blob store id (OIDC auth, unused: the api passes its token)'],
  ['BLOB_WEBHOOK_PUBLIC_KEY', 'Blob client-upload webhooks (unused)'],
  ['ENABLE_EXPERIMENTAL_COREPACK', 'read by Vercel before install (pnpm from packageManager)'],
]);

const task = process.argv[2];
if (!task || !task.includes('#')) {
  console.error('usage: node scripts/check-platform-env.mjs <package>#<task>');
  process.exit(2);
}

const platformEnv = (process.env.TURBO_PLATFORM_ENV ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);
if (platformEnv.length === 0) {
  if (process.env.VERCEL === '1') console.log('check-platform-env: TURBO_PLATFORM_ENV is empty');
  process.exit(0);
}

const turbo = JSON.parse(readFileSync(new URL('../turbo.json', import.meta.url), 'utf8'));
// A `<package>#<task>` entry replaces the generic `<task>` entry for that package.
const config = turbo.tasks[task] ?? turbo.tasks[task.split('#')[1]] ?? {};
const patterns = [
  ...(turbo.globalEnv ?? []),
  ...(turbo.globalPassThroughEnv ?? []),
  ...(config.env ?? []),
  ...(config.passThroughEnv ?? []),
];

/** turbo.json patterns: `*` wildcards, `!` excludes. */
function declared(name) {
  const matches = (pattern) =>
    new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`).test(
      name,
    );
  const excluded = patterns.some((p) => p.startsWith('!') && matches(p.slice(1)));
  return !excluded && patterns.some((p) => !p.startsWith('!') && matches(p));
}

const missing = platformEnv.filter((name) => !PLATFORM_ONLY.has(name) && !declared(name));
if (missing.length > 0) {
  console.warn(
    `Warning - set on the Vercel project but not declared for ${task} in turbo.json` +
      ' (env or passThroughEnv), so the build does not see them:',
  );
  for (const name of missing) console.warn(`  - ${name}`);
  console.warn('Declare them in turbo.json, or add them to PLATFORM_ONLY in this script.');
}
