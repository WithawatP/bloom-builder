// Shared by `pnpm dev:lan` (scripts/dev-lan.mjs) and `pnpm preview:lan` (scripts/preview-lan.mjs):
// find this computer's Wi-Fi address and the env that makes web + api work from a phone on it,
// without editing any .env file (process env beats the .env files in both apps).
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';

export const WEB_PORT = 3000;
export const API_PORT = 4000;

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

/**
 * The LAN address to use (LAN_IP=… picks it by hand, e.g. with several network adapters) and the
 * others found. Exits with a message when there is none.
 */
export function pickLanAddress(command) {
  const candidates = lanAddresses();
  const ip = process.env.LAN_IP || candidates[0]?.address;
  if (!ip) {
    console.error(`${command}: no LAN IPv4 address found. Connect to Wi-Fi, or set LAN_IP=…`);
    process.exit(1);
  }
  return { ip, others: candidates.filter((c) => c.address !== ip) };
}

/**
 * The env for both apps:
 *   - NEXT_PUBLIC_API_SAME_HOST_PORT: the web calls the api on the host the page was opened on
 *     (http://<LAN IP>:4000 on the phone, http://localhost:4000 on this computer), so the refresh
 *     cookie stays same-site on both and sign-in keeps working (apps/web/lib/api.ts). Read by the
 *     dev server at run time, and baked into the bundle by `next build`;
 *   - WEB_ORIGIN: CORS for both origins (apps/api/src/config/env.ts);
 *   - API_PUBLIC_URL: links to locally stored bouquet snapshots work on the phone;
 *   - DEV_ALLOWED_ORIGINS: Next's allowedDevOrigins (dev assets / HMR from another device).
 */
export function lanEnv(ip, ports = { web: WEB_PORT, api: API_PORT }) {
  return {
    ...process.env,
    NEXT_PUBLIC_API_SAME_HOST_PORT: String(ports.api),
    WEB_ORIGIN: `http://localhost:${ports.web},http://${ip}:${ports.web}`,
    API_PUBLIC_URL: `http://${ip}:${ports.api}`,
    DEV_ALLOWED_ORIGINS: ip,
  };
}

export function banner(title, ip, others, ports = { web: WEB_PORT, api: API_PORT }) {
  return [
    '',
    `  ${title}`,
    `  Phone (same Wi-Fi):  http://${ip}:${ports.web}`,
    `  This computer:       http://localhost:${ports.web}`,
    `  api:                 http://${ip}:${ports.api}`,
    others.length > 0
      ? `  Other addresses: ${others
          .map((c) => `${c.address} (${c.name})`)
          .join(', ')} — pick one with LAN_IP=…`
      : '',
    '  If the phone cannot connect, allow Node.js through the firewall on private networks.',
    '',
  ]
    .filter((line) => line !== '')
    .join('\n');
}

/** Resolves true when nothing is listening on `port` (any interface). */
export function portFree(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, () => server.close(() => resolve(true)));
  });
}

/**
 * Runs a pnpm command line with `env` (one command string through the shell, so `pnpm` resolves
 * to pnpm.cmd on Windows). Each stdout chunk is echoed, prefixed with `label` when given, and
 * handed to `onOutput`.
 */
export function run(command, env, { label, onOutput } = {}) {
  const child = spawn(command, { env, stdio: ['inherit', 'pipe', 'pipe'], shell: true });
  const prefix = label ? `${label} │ ` : '';
  const echo = (stream) => (chunk) => {
    const text = String(chunk);
    stream.write(prefix ? text.replace(/^(?=.)/gm, prefix) : text);
    onOutput?.(text);
  };
  child.stdout.on('data', echo(process.stdout));
  child.stderr.on('data', echo(process.stderr));
  return child;
}

/**
 * Stops a child started by `run` and everything under it. With `shell: true` the child is the
 * shell; on Windows killing it leaves pnpm / next / node running, so the whole tree goes.
 */
export function stopTree(child) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}
