// `pnpm --filter web check:dev-pages`: proves the development-only pages (`page.dev.tsx`, e.g.
// /[locale]/dev/sounds) are not part of a production build.
//   1. `next build` into .next-prodcheck/ (NEXT_DIST_DIR), so a running `next dev` keeps .next/;
//   2. no built file mentions the sound lab (its route or its code);
//   3. `next start` on :3310 answers 404 for /th/dev/sounds and /en/dev/sounds (and 200 for /th).
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const web = join(import.meta.dirname, '..');
const distDir = '.next-prodcheck';
const port = 3310;
const env = { ...process.env, NEXT_DIST_DIR: distDir, NODE_ENV: 'production' };
// Strings that only the sound lab has.
const MARKERS = ['sound-lab', 'ห้องทดลองเสียง', '[locale]/dev/sounds'];

function run(command, args) {
  return spawn([command, ...args].join(' '), {
    cwd: web,
    env,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const failures = [];
rmSync(join(web, distDir), { recursive: true, force: true });

console.log('check:dev-pages: next build (production)…');
const build = run('pnpm', ['exec', 'next', 'build']);
let buildLog = '';
build.stdout.on('data', (d) => (buildLog += d));
build.stderr.on('data', (d) => (buildLog += d));
const buildCode = await new Promise((resolve) => build.on('exit', resolve));
if (buildCode !== 0) {
  console.error(buildLog);
  console.error(`check:dev-pages: the build failed (exit ${buildCode})`);
  process.exit(1);
}

const built = files(join(web, distDir)).filter(
  (f) => !f.includes(`${distDir}\\cache`) && !f.includes(`${distDir}/cache`),
);
for (const file of built) {
  if (!/\.(js|html|json|rsc|txt|map|body|meta)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  for (const marker of MARKERS) {
    if (text.includes(marker)) failures.push(`"${marker}" found in ${file.slice(web.length + 1)}`);
  }
}
console.log(`check:dev-pages: scanned ${built.length} built files for ${MARKERS.join(', ')}`);

const server = run('pnpm', ['exec', 'next', 'start', '--port', String(port)]);
try {
  const base = `http://localhost:${port}`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      await fetch(base);
      break;
    } catch {
      if (Date.now() > deadline) throw new Error('next start did not answer within 60 s');
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  for (const [path, expected] of [
    ['/th', 200],
    ['/th/dev/sounds', 404],
    ['/en/dev/sounds', 404],
  ]) {
    const res = await fetch(base + path, { redirect: 'manual' });
    console.log(`check:dev-pages: GET ${path} → ${res.status}`);
    if (res.status !== expected)
      failures.push(`GET ${path} answered ${res.status}, expected ${expected}`);
  }
} finally {
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(server.pid), '/t', '/f']);
  else server.kill();
}

if (failures.length) {
  console.error(`check:dev-pages: FAILED\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('check:dev-pages: OK — the development pages are not in the production build');
