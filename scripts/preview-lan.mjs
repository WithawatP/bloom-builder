// `pnpm preview:lan`: a production build of web + api, served to a phone on the same Wi-Fi — for
// testing real speed on the phone (`pnpm dev:lan` serves unminified dev bundles compiled on
// demand, so it is far slower than the real site). Same address and env as dev:lan
// (scripts/lan.mjs); LAN_IP=192.168.1.20 picks the address by hand.
//
//   1. `pnpm build` (turbo: shared → web `next build` + api `nest build`) with the LAN env, so
//      NEXT_PUBLIC_API_SAME_HOST_PORT is baked into the web bundle (turbo hashes it: a later plain
//      `pnpm build` does not reuse this build from the cache, nor the other way round);
//   2. web `next start` on :3000 and api `node dist/main` on :4000, side by side.
//
// The api keeps NODE_ENV from apps/api/.env (development): the refresh cookie stays non-Secure
// over plain http, and the mock payment provider is allowed. The web runs as production.
// Ports 3000/4000 by default, as in dev. To run it beside a running `pnpm dev` (e.g. to compare),
// pick others: PREVIEW_WEB_PORT=3100 PREVIEW_API_PORT=4100 pnpm preview:lan.
import {
  API_PORT,
  banner,
  lanEnv,
  pickLanAddress,
  portFree,
  run,
  stopTree,
  WEB_PORT,
} from './lan.mjs';

const { ip, others } = pickLanAddress('preview:lan');
const ports = {
  web: Number(process.env.PREVIEW_WEB_PORT || WEB_PORT),
  api: Number(process.env.PREVIEW_API_PORT || API_PORT),
};

const busy = [];
for (const port of [ports.web, ports.api]) if (!(await portFree(port))) busy.push(port);
if (busy.length > 0) {
  console.error(
    `preview:lan: port ${busy.join(' and ')} already in use. Stop pnpm dev / dev:lan first, or` +
      ' pick other ports: PREVIEW_WEB_PORT=3100 PREVIEW_API_PORT=4100 pnpm preview:lan',
  );
  process.exit(1);
}

const env = {
  ...lanEnv(ip, ports),
  // The api port (apps/api/.env has the dev one), and the web's server-side calls to it.
  PORT: String(ports.api),
  NEXT_PUBLIC_API_URL: `http://localhost:${ports.api}`,
};
delete env.DEV_ALLOWED_ORIGINS; // dev server only

console.log(`\n  preview:lan: building for production (http://${ip}:${ports.web})…\n`);
const started = Date.now();
const build = run('pnpm build', env);
const buildCode = await new Promise((resolve) => build.on('exit', resolve));
if (buildCode !== 0) {
  console.error(`\npreview:lan: the build failed (exit ${buildCode}).`);
  process.exit(buildCode ?? 1);
}
console.log(`\n  preview:lan: built in ${Math.round((Date.now() - started) / 1000)} s\n`);

const children = [
  run(`pnpm --filter web exec next start --port ${ports.web}`, env, { label: 'web' }),
  run('pnpm --filter api start:prod', env, {
    label: 'api',
    onOutput: (text) => {
      if (/API listening on/.test(text)) ready('api');
    },
  }),
];
children[0].stdout.on('data', (chunk) => {
  if (/Ready in|ready started|started server/i.test(String(chunk))) ready('web');
});

const up = new Set();
function ready(name) {
  up.add(name);
  if (up.size === 2) {
    console.log(
      `\n${banner('Bloom Builder (production build) on your Wi-Fi', ip, others, ports)}\n`,
    );
    console.log(`  ▶ Open on your phone: http://${ip}:${ports.web}\n`);
  }
}

let stopping = false;
const stop = () => {
  stopping = true;
  for (const child of children) stopTree(child);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// One side exiting (crash, or Ctrl+C) stops the other.
for (const child of children) {
  child.on('exit', (code) => {
    if (!stopping) {
      stop();
      process.exitCode = code ?? 1;
    }
    if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) process.exit();
  });
}
