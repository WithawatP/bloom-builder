// `pnpm dev:lan`: the same as `pnpm dev` (web :3000 + api :4000 through turbo), reachable from a
// phone on the same Wi-Fi, without editing any .env file. It finds this computer's LAN address and
// starts the apps with (process env beats the .env files in both apps):
//   - NEXT_PUBLIC_API_SAME_HOST_PORT=4000: the web calls the api on the host the page was opened
//     on (http://<LAN IP>:4000 on the phone, http://localhost:4000 on this computer), so the
//     refresh cookie stays same-site on both and sign-in keeps working (apps/web/lib/api.ts);
//   - WEB_ORIGIN=http://localhost:3000,http://<LAN IP>:3000: CORS for both (apps/api/src/config/env.ts);
//   - API_PUBLIC_URL=http://<LAN IP>:4000: links to locally stored bouquet snapshots work on the phone;
//   - DEV_ALLOWED_ORIGINS=<LAN IP>: Next's allowedDevOrigins (dev assets / HMR from another device).
// LAN_IP=192.168.1.20 picks the address by hand (e.g. with several network adapters).
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const WEB_PORT = 3000;
const API_PORT = 4000;

/** Virtual adapters (WSL, Hyper-V, VirtualBox, VMware, Docker, VPNs) are not the Wi-Fi. */
const VIRTUAL =
  /vethernet|wsl|hyper-v|virtualbox|vboxnet|vmware|vmnet|docker|br-|loopback|tailscale|zerotier|radmin|hamachi|utun|tun|tap/i;

/** Private IPv4 ranges, most likely home Wi-Fi first. */
function rank(address) {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 2;
  return 3;
}

export function lanAddresses(interfaces = networkInterfaces()) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const info of list ?? []) {
      const v4 = info.family === 'IPv4' || info.family === 4;
      if (!v4 || info.internal || info.address.startsWith('169.254.')) continue;
      found.push({ name, address: info.address, virtual: VIRTUAL.test(name) });
    }
  }
  return found.sort(
    (a, b) => Number(a.virtual) - Number(b.virtual) || rank(a.address) - rank(b.address),
  );
}

const candidates = lanAddresses();
const ip = process.env.LAN_IP || candidates[0]?.address;
if (!ip) {
  console.error('dev:lan: no LAN IPv4 address found. Connect to Wi-Fi, or set LAN_IP=…');
  process.exit(1);
}

const webUrl = `http://${ip}:${WEB_PORT}`;
const env = {
  ...process.env,
  NEXT_PUBLIC_API_SAME_HOST_PORT: String(API_PORT),
  WEB_ORIGIN: `http://localhost:${WEB_PORT},${webUrl}`,
  API_PUBLIC_URL: `http://${ip}:${API_PORT}`,
  DEV_ALLOWED_ORIGINS: ip,
};

const banner = [
  '',
  '  Bloom Builder on your Wi-Fi',
  `  Phone (same Wi-Fi):  ${webUrl}`,
  `  This computer:       http://localhost:${WEB_PORT}`,
  `  api:                 http://${ip}:${API_PORT}`,
  candidates.length > 1
    ? `  Other addresses: ${candidates
        .filter((c) => c.address !== ip)
        .map((c) => `${c.address} (${c.name})`)
        .join(', ')} — pick one with LAN_IP=…`
    : '',
  '  If the phone cannot connect, allow Node.js through the firewall on private networks.',
  '',
]
  .filter((line) => line !== '')
  .join('\n');
console.log(`\n${banner}\n`);

// The same turbo pipeline as `pnpm dev` (builds packages/shared first).
// (one command string: through the shell, so `pnpm` resolves to pnpm.cmd on Windows)
const child = spawn('pnpm dev', { env, stdio: ['inherit', 'pipe', 'inherit'], shell: true });
let shownAgain = false;
child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  // Once both servers are up, repeat where to go (it scrolls away under the build output).
  if (!shownAgain && /API listening on/.test(String(chunk))) {
    shownAgain = true;
    setTimeout(() => console.log(`\n  ▶ Open on your phone: ${webUrl}\n`), 1500);
  }
});
const stop = (signal) => child.kill(signal);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));
