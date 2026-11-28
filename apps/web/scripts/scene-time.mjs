// Empty builder: time from navigation to the scene's first full draw (performance mark
// bb:scene-drawn, lib/builder/scene-drawn.ts) on a phone profile (Pixel 7, 4× CPU slowdown),
// cold cache, against a running production build (`pnpm build`, then web `next start` + api):
//
//   pnpm --filter web scene:time -- [runs=5] [label]     LAT=400 MBPS=1.6 for a slow 4G profile
//
// Also counts the flower models requested before that draw (M5.3: none).
import { chromium, devices } from 'playwright';

const args = process.argv.slice(2).filter((a) => a !== '--');
const runs = Number(args[0] ?? 5);
const label = args[1] ?? '';
const base = process.env.WEB_URL ?? 'http://localhost:3000';
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const results = [];
for (let i = 0; i < runs; i++) {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: Number(process.env.LAT ?? 150),
    downloadThroughput: (Number(process.env.MBPS ?? 9) * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
  const glbs = [];
  page.on('request', (r) => {
    if (r.url().endsWith('.glb')) glbs.push({ url: r.url().split('/').pop(), t: Date.now() });
  });
  const start = Date.now();
  await page.goto(`${base}/th/builder`);
  const drawn = await page.waitForFunction(
    () => performance.getEntriesByName('bb:scene-drawn')[0]?.startTime,
    null,
    { timeout: 60_000, polling: 50 },
  );
  const ms = await drawn.jsonValue();
  const drawnAt = start + ms;
  const before = glbs.filter((g) => g.t < drawnAt && g.url.startsWith('flower_')).length;
  results.push({ ms, flowerGlbsBefore: before });
  console.log(
    `${label} run ${i + 1}: scene drawn ${(ms / 1000).toFixed(2)} s · flower models requested before it: ${before}`,
  );
  await context.close();
}
const sorted = results.map((r) => r.ms).sort((a, b) => a - b);
console.log(
  `${label} median ${(sorted[Math.floor(sorted.length / 2)] / 1000).toFixed(2)} s · mean ${(sorted.reduce((a, b) => a + b, 0) / sorted.length / 1000).toFixed(2)} s`,
);
await browser.close();
