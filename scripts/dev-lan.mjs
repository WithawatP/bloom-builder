// `pnpm dev:lan`: the same as `pnpm dev` (web :3000 + api :4000 through turbo), reachable from a
// phone on the same Wi-Fi, without editing any .env file. It finds this computer's LAN address and
// starts the apps with the env from scripts/lan.mjs (lanEnv); turbo passes it through
// (`passThroughEnv` of the dev task). LAN_IP=192.168.1.20 picks the address by hand.
// For real-speed testing on the phone use `pnpm preview:lan` (a production build) instead.
import { banner, lanEnv, pickLanAddress, run, stopTree, WEB_PORT } from './lan.mjs';

const { ip, others } = pickLanAddress('dev:lan');
console.log(`\n${banner('Bloom Builder on your Wi-Fi', ip, others)}\n`);

// The same turbo pipeline as `pnpm dev` (builds packages/shared first).
let shownAgain = false;
const child = run('pnpm dev', lanEnv(ip), {
  onOutput: (text) => {
    // Once both servers are up, repeat where to go (it scrolls away under the build output).
    if (!shownAgain && /API listening on/.test(text)) {
      shownAgain = true;
      setTimeout(() => console.log(`\n  ▶ Open on your phone: http://${ip}:${WEB_PORT}\n`), 1500);
    }
  },
});
const stop = () => stopTree(child);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));
