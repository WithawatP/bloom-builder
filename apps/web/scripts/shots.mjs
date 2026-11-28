// Review pack: fixed screenshots of the 3D builder (`pnpm shots`), saved to
// docs/review/<branch>/[<tag>/]<name>.png — never committed (docs/review/ is gitignored).
//
//   pnpm shots                         every shot
//   pnpm shots -- --only=light-test    some shots (comma-separated names, without .png)
//   pnpm shots -- --tag=layout-a       into a sub-folder (before/after, A/B variants)
//   pnpm shots -- --url=http://localhost:3000
//   pnpm shots -- --query=toneMapping=aces   extra query for every shot (debug flags)
//   pnpm shots -- --ribbons            ribbon colour candidates on white, pink and black paper
//   pnpm shots -- --fps                frames per second, desktop and mobile (fps.json)
//   pnpm shots -- --m65                M6.5 flower models: six of each kind, mixed, small, three roses,
//                                      carnations next to roses
//                                      (desktop + 375px phone); --m65=rose,daisy for some kinds
//
// Uses the running web dev server (SHOTS_URL / --url, default http://localhost:3000) or starts
// `next dev` on port 3100 for the run. The api is not needed: requests to it are answered here
// with a fixed catalogue built from the seed palette, and a signed-in session. The bouquet is set
// through the development-only window.__bbDebug hook (components/builder/scene/SceneDebug.tsx);
// reduced motion is on, so nothing drifts or flies and every run draws the same pictures.
// light-test.png also writes light-test.json: the colour of the lit and shaded sides of the grey
// and white test spheres (DESIGN.md §7). stats.json: triangles in the scene per shot.
import { execSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { seedPalette } from '../../../packages/shared/src/theme.ts';

const webDir = fileURLToPath(new URL('..', import.meta.url));
const repoDir = fileURLToPath(new URL('../../..', import.meta.url));
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((a) => a.startsWith('--'))
    .map((a) => {
      const [k, ...v] = a.slice(2).split('=');
      return [k, v.join('=') || 'true'];
    }),
);

// ---------------------------------------------------------------- catalogue fixture

const oid = (n) => n.toString(16).padStart(24, '0');
const F = seedPalette.flowers;
const flower = (n, slug, en, th, colorHex, modelKey) => ({
  id: oid(n),
  slug,
  name: { th, en },
  description: { th: '', en: '' },
  pricePerStemSatang: 3500,
  colorHex,
  modelKey,
  thumbnailUrl: null,
  sellableStock: 50,
  soldOut: false,
});
const FLOWERS = {
  tulip: flower(1, 'tulip', 'Tulip', 'ทิวลิป', F.tulip, 'tulip'),
  tulipWhite: flower(2, 'tulip-white', 'White tulip', 'ทิวลิปขาว', F.tulipWhite, 'tulip_white'),
  rosePink: flower(3, 'rose-pink', 'Pink rose', 'กุหลาบชมพู', F.rosePink, 'rose_pink'),
  daisy: flower(4, 'daisy', 'Daisy', 'เดซี่', F.daisy, 'daisy'),
  hydrangea: flower(5, 'hydrangea', 'Hydrangea', 'ไฮเดรนเยีย', F.hydrangea, 'hydrangea'),
  roseRed: flower(6, 'rose-red', 'Red rose', 'กุหลาบแดง', F.roseRed, 'rose_red'),
  // M6.5: the rest of the shop.
  peony: flower(7, 'peony', 'Peony', 'พีโอนี', F.peony, 'peony'),
  lily: flower(8, 'lily', 'Lily', 'ลิลลี่', F.lily, 'lily'),
  roseWhite: flower(9, 'rose-white', 'White rose', 'กุหลาบขาว', F.roseWhite, 'rose_white'),
  sunflower: flower(10, 'sunflower', 'Sunflower', 'ทานตะวัน', F.sunflower, 'sunflower'),
  carnation: flower(11, 'carnation', 'Carnation', 'คาร์เนชั่น', F.carnation, 'carnation'),
  gypsophila: flower(12, 'gypsophila', "Baby's breath", 'ยิปโซ', F.gypsophila, 'gypsophila'),
};
const option = (n, en, colorHex, priceSatang) => ({
  id: oid(n),
  name: { th: en, en },
  colorHex,
  priceSatang,
});
const P = seedPalette.papers;
const R = seedPalette.ribbons;
// The seed's order (apps/api/src/seed/seed-data.ts): the builder picks the first of each.
const PAPERS = {
  blush: option(101, 'Blush', P.blush, 3500),
  kraft: option(102, 'Kraft', P.kraft, 3000),
  cream: option(103, 'Cream', P.cream, 3500),
  white: option(104, 'White', P.white, 3500),
  black: option(105, 'Black', P.black, 3500),
};
// Ribbon colour candidates (--ribbons): light leaf greens, compared on white, pink and black paper.
export const GREEN_CANDIDATES = {
  leaf: '#8cbf6a',
  spring: '#a8cf86',
  mint: '#6fb07a',
};
const RIBBONS = {
  ...Object.fromEntries(
    Object.entries(GREEN_CANDIDATES).map(([name, hex], i) => [
      `green-${name}`,
      option(250 + i, `Green ${name}`, hex, 2500),
    ]),
  ),
  green: option(201, 'Green', R.green, 2500),
  salmon: option(202, 'Salmon', R.salmon, 2500),
  white: option(203, 'White', R.white, 2500),
};
const CATALOG = {
  flowers: Object.values(FLOWERS),
  papers: Object.values(PAPERS),
  ribbons: Object.values(RIBBONS),
  deliveryZones: [
    { province: 'bangkok', feeSatang: 6000 },
    { province: 'pathum_thani', feeSatang: 8000 },
  ],
  stockDate: '2026-12-01',
};
const NOW = '2026-11-20T00:00:00.000Z';
const AUTH = {
  accessToken: 'review-pack',
  tokenType: 'Bearer',
  expiresIn: 3600,
  user: {
    id: oid(900),
    email: 'review@example.com',
    role: 'customer',
    name: 'Review',
    phone: null,
    locale: 'th',
    authProviders: ['local'],
    createdAt: NOW,
    updatedAt: NOW,
  },
};

// ---------------------------------------------------------------- shots

/** [slot, flower] pairs. */
const stems = (...pairs) => pairs.map(([slot, f], i) => ({ id: `s${i}`, flowerId: f.id, slot }));
// Six stems, Blender tulips (orange and white) mixed with procedural placeholders.
const SIX = stems(
  [0, FLOWERS.rosePink],
  [1, FLOWERS.tulip],
  [2, FLOWERS.hydrangea],
  [3, FLOWERS.tulipWhite],
  [4, FLOWERS.tulip],
  [5, FLOWERS.tulipWhite],
);
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 375, height: 812 };
const THREE_QUARTER = -Math.PI / 4; // front-left, the lit side

const SHOTS = [
  // Small bouquets of one and two stems (the first slots of FILL_ORDER).
  { name: 'desktop-small-1', viewport: DESKTOP, stems: stems([3, FLOWERS.tulip]) },
  {
    name: 'desktop-small-2',
    viewport: DESKTOP,
    stems: stems([3, FLOWERS.tulip], [0, FLOWERS.tulipWhite]),
  },
  {
    // Three stems make a small bouquet (SPEC §6: 1–3 stems), here on the desktop layout.
    name: 'desktop-large-3',
    viewport: DESKTOP,
    stems: stems([0, FLOWERS.tulip], [1, FLOWERS.tulipWhite], [3, FLOWERS.rosePink]),
  },
  {
    // The smallest large bouquet: four stems, two empty slots.
    name: 'desktop-large-4',
    viewport: DESKTOP,
    // The first four of FILL_ORDER (middle centre, top left, top right, front).
    stems: stems(
      [3, FLOWERS.tulip],
      [0, FLOWERS.tulipWhite],
      [1, FLOWERS.rosePink],
      [5, FLOWERS.tulip],
    ),
  },
  { name: 'desktop-large-6', viewport: DESKTOP, stems: SIX },
  { name: 'desktop-large-6-34', viewport: DESKTOP, stems: SIX, azimuth: THREE_QUARTER },
  {
    name: 'desktop-large-5-gap',
    viewport: DESKTOP,
    stems: SIX.filter((s) => s.slot !== 2), // middle-left empty
  },
  {
    name: 'mobile-small-3',
    viewport: MOBILE,
    stems: stems([0, FLOWERS.tulip], [1, FLOWERS.tulipWhite], [3, FLOWERS.rosePink]),
  },
  { name: 'paper-white', viewport: DESKTOP, stems: SIX, paper: PAPERS.white },
  { name: 'paper-black', viewport: DESKTOP, stems: SIX, paper: PAPERS.black },
  { name: 'light-test', viewport: DESKTOP, stems: [], query: '?lightTest=1', lightTest: true },
];

// M6.5: every flower model in the scene (docs/review/<branch>/[<tag>/]m65-*.png).
const M65_KINDS = {
  tulip: FLOWERS.tulip,
  rose: FLOWERS.rosePink,
  peony: FLOWERS.peony,
  daisy: FLOWERS.daisy,
  hydrangea: FLOWERS.hydrangea,
  lily: FLOWERS.lily,
  sunflower: FLOWERS.sunflower,
  carnation: FLOWERS.carnation,
  gypsophila: FLOWERS.gypsophila,
};
const MIXED = stems(
  [0, FLOWERS.sunflower],
  [1, FLOWERS.peony],
  [2, FLOWERS.lily],
  [3, FLOWERS.rosePink],
  [4, FLOWERS.hydrangea],
  [5, FLOWERS.carnation],
);
const MIXED_B = stems(
  [0, FLOWERS.gypsophila],
  [1, FLOWERS.roseRed],
  [2, FLOWERS.daisy],
  [3, FLOWERS.tulip],
  [4, FLOWERS.gypsophila],
  [5, FLOWERS.roseWhite],
);
function m65Shots(kinds) {
  const both = (name, extra) => [
    { name: `${name}-desktop`, viewport: DESKTOP, ...extra },
    { name: `${name}-mobile`, viewport: MOBILE, ...extra },
  ];
  const six = (f) => stems(...[0, 1, 2, 3, 4, 5].map((slot) => [slot, f]));
  const singles = kinds.flatMap((kind) => both(`m65-${kind}-6`, { stems: six(M65_KINDS[kind]) }));
  if (kinds.length !== Object.keys(M65_KINDS).length) return singles;
  return [
    ...both('m65-mixed-6', { stems: MIXED }),
    { name: 'm65-mixed-6-34-desktop', viewport: DESKTOP, stems: MIXED, azimuth: THREE_QUARTER },
    ...both('m65-mixed-6b', { stems: MIXED_B }),
    ...both('m65-mixed-5-gap', { stems: MIXED.filter((s) => s.slot !== 2) }),
    ...both('m65-small-2', { stems: stems([3, FLOWERS.sunflower], [0, FLOWERS.rosePink]) }),
    ...both('m65-roses-3', {
      stems: stems([0, FLOWERS.rosePink], [1, FLOWERS.roseRed], [3, FLOWERS.roseWhite]),
    }),
    ...both('m65-roses-6', {
      stems: stems(
        [0, FLOWERS.roseRed],
        [1, FLOWERS.roseWhite],
        [2, FLOWERS.rosePink],
        [3, FLOWERS.roseRed],
        [4, FLOWERS.roseWhite],
        [5, FLOWERS.rosePink],
      ),
    }),
    // Round 2: carnations and pink roses side by side must read as two different flowers.
    ...both('m65-carnation-rose-6', {
      stems: stems(
        [0, FLOWERS.carnation],
        [1, FLOWERS.rosePink],
        [2, FLOWERS.rosePink],
        [3, FLOWERS.carnation],
        [4, FLOWERS.carnation],
        [5, FLOWERS.rosePink],
      ),
    }),
    ...both('m65-carnation-rose-2', {
      stems: stems([3, FLOWERS.carnation], [0, FLOWERS.rosePink]),
    }),
    { name: 'm65-mixed-6-paper-white', viewport: DESKTOP, stems: MIXED, paper: PAPERS.white },
    { name: 'm65-mixed-6-paper-black', viewport: DESKTOP, stems: MIXED, paper: PAPERS.black },
    ...singles,
  ];
}

// ---------------------------------------------------------------- server

async function reachable(url) {
  try {
    const res = await fetch(url, { redirect: 'manual' });
    return res.status < 500;
  } catch {
    return false;
  }
}

async function startServer() {
  const given = args.url ?? process.env.SHOTS_URL ?? 'http://localhost:3000';
  if (await reachable(given)) return { base: given, stop: () => {} };
  const base = 'http://localhost:3100';
  console.log(`no server at ${given}; starting next dev on :3100`);
  const child = spawn('pnpm', ['exec', 'next', 'dev', '--port', '3100'], {
    cwd: webDir,
    shell: true,
    stdio: 'ignore',
  });
  for (let i = 0; i < 120; i++) {
    if (await reachable(base)) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const stop = () => {
    if (process.platform === 'win32') {
      try {
        execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
      } catch {
        // already gone
      }
    } else child.kill();
  };
  return { base, stop };
}

// ---------------------------------------------------------------- page

async function mockApi(page, origin) {
  const cors = {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  };
  await page.route(`${API}/**`, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body) =>
      route.fulfill({
        status,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    if (path === '/auth/refresh') return json(200, AUTH);
    if (path === '/me') return json(200, AUTH.user);
    if (path === '/catalog') return json(200, CATALOG);
    return json(404, { code: 'NOT_FOUND', message: `review pack: no stub for ${path}` });
  });
}

/** Mean colour of the brightest and darkest 15% of the pixels inside a circle of the PNG. */
async function sphereSides(page, png, centre, radiusPx) {
  return page.evaluate(
    async ({ data, centre, radiusPx }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const r = Math.floor(radiusPx * 0.85); // stay off the anti-aliased rim
      const { data: px } = ctx.getImageData(centre.x - r, centre.y - r, 2 * r, 2 * r);
      const samples = [];
      for (let y = 0; y < 2 * r; y++) {
        for (let x = 0; x < 2 * r; x++) {
          if ((x - r) ** 2 + (y - r) ** 2 > r * r) continue;
          const i = (y * 2 * r + x) * 4;
          samples.push([px[i], px[i + 1], px[i + 2]]);
        }
      }
      const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      samples.sort((a, b) => lum(b) - lum(a));
      const n = Math.max(1, Math.floor(samples.length * 0.15));
      const mean = (list) =>
        list.reduce((s, p) => s.map((v, k) => v + p[k] / list.length), [0, 0, 0]).map(Math.round);
      return {
        lit: mean(samples.slice(0, n)),
        shaded: mean(samples.slice(-n)),
        brightest: samples[0],
        clipped: samples.filter((p) => p.some((v) => v >= 254)).length / samples.length,
      };
    },
    { data: png.toString('base64'), centre, radiusPx },
  );
}

async function pixelAt(page, png, point, size = 6) {
  return page.evaluate(
    async ({ data, point, size }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const { data: px } = ctx.getImageData(point.x - size / 2, point.y - size / 2, size, size);
      const sum = [0, 0, 0];
      for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += px[i + k];
      return sum.map((v) => Math.round(v / (px.length / 4)));
    },
    { data: png.toString('base64'), point, size },
  );
}

async function shoot(browser, base, shot, outDir) {
  const context = await browser.newContext({
    viewport: shot.viewport,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    locale: 'th-TH',
  });
  await context.addInitScript(() => window.localStorage.setItem('bb_has_session', '1'));
  const page = await context.newPage();
  page.on('pageerror', (e) => console.warn(`  [${shot.name}] page error: ${e.message}`));
  await mockApi(page, base);
  const query = new URLSearchParams(shot.query ?? '');
  for (const [k, v] of new URLSearchParams(args.query ?? '')) query.set(k, v);
  const search = query.size ? `?${query}` : '';
  await page.goto(`${base}/th/builder${search}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__bbDebug), null, { timeout: 120_000 });

  await page.evaluate(
    ({ stems, paperId, ribbonId }) => {
      const debug = window.__bbDebug;
      debug.builder.setState({ stems, paperId, ribbonId, history: [] });
      debug.ui.setState({ selectedStemId: null });
    },
    {
      stems: shot.stems,
      paperId: (shot.paper ?? PAPERS.blush).id,
      ribbonId: (shot.ribbon ?? RIBBONS.green).id,
    },
  );
  if (shot.azimuth !== undefined) {
    await page.evaluate((theta) => window.__bbDebug.setAzimuth(theta), shot.azimuth);
  }
  // Models load (preloaded .glb), stems fade in (150ms under reduced motion), demand frames settle.
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__bbDebug.invalidate());
  await page.waitForTimeout(400);

  const canvas = page.locator('canvas').first();
  const path = join(outDir, `${shot.name}.png`);
  const png = await canvas.screenshot({ path });
  const triangles = await page.evaluate(() => window.__bbDebug.triangles());
  stats[shot.name] = { triangles };
  console.log(`  ${shot.name}.png (${triangles.scene} triangles in the scene)`);

  if (shot.lightTest) {
    const box = await canvas.boundingBox();
    const scale = 2; // deviceScaleFactor
    const toPng = (p) => ({
      x: Math.round((p.x - box.x) * scale),
      y: Math.round((p.y - box.y) * scale),
    });
    const result = {};
    const spheres = await page.evaluate(() => window.__bbDebug.lightTestSpheres);
    for (const sphere of spheres) {
      const c = await page.evaluate((p) => window.__bbDebug.project(p), sphere.position);
      const e = await page.evaluate(
        ([x, y, z, r]) => window.__bbDebug.project([x, y + r, z]),
        [...sphere.position, sphere.radius],
      );
      const radiusPx = Math.hypot(e.x - c.x, e.y - c.y) * scale;
      const sides = await sphereSides(page, png, toPng(c), radiusPx);
      result[sphere.name] = { ...sides, litRminusB: sides.lit[0] - sides.lit[2] };
    }
    // The cloud top in front of the spheres, and the page background beside the cloud.
    const cloud = await page.evaluate(() => window.__bbDebug.project([0, 0.012, 0.12]));
    result.cloudTop = await pixelAt(page, png, toPng(cloud));
    result.background = await pixelAt(page, png, { x: 20, y: 20 });
    writeFileSync(join(outDir, 'light-test.json'), `${JSON.stringify(result, null, 2)}\n`);
    console.log('  light-test.json', JSON.stringify(result));
  }
  await context.close();
}

// ---------------------------------------------------------------- main

const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repoDir }).toString().trim();
const outDir = join(repoDir, 'docs', 'review', branch, ...(args.tag ? [args.tag] : []));
mkdirSync(outDir, { recursive: true });
// --ribbons: every green candidate on white, pink (blush) and black paper, six stems.
const RIBBON_SHOTS = Object.keys(GREEN_CANDIDATES).flatMap((green) =>
  ['white', 'blush', 'black'].map((paper) => ({
    name: `ribbon-${green}-${paper}`,
    viewport: DESKTOP,
    stems: SIX,
    paper: PAPERS[paper],
    ribbon: RIBBONS[`green-${green}`],
  })),
);
const only = args.only ? new Set(args.only.split(',')) : null;
const m65Kinds =
  args.m65 === 'true' ? Object.keys(M65_KINDS) : (args.m65?.split(',').filter(Boolean) ?? null);
const selected = args.ribbons
  ? RIBBON_SHOTS
  : m65Kinds
    ? m65Shots(m65Kinds).filter((s) => !only || only.has(s.name))
    : SHOTS.filter((s) => !only || only.has(s.name));

const server = await startServer();

// --fps: frames per second with six stems (shadows on), desktop and mobile viewports, drawing
// continuously for 4 s each, on the GPU when Chromium gets one (the renderer is reported).
if (args.fps) {
  // The GPU, and SwiftShader (software rendering) as a stand-in for a weak phone GPU.
  const browsers = {
    gpu: await chromium.launch({
      args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
    }),
    software: await chromium.launch({
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    }),
  };
  const out = {};
  for (const [name, viewport, gpu] of [
    ['desktop', DESKTOP, browsers.gpu],
    ['mobile', MOBILE, browsers.gpu],
    ['desktop-software', DESKTOP, browsers.software],
    ['mobile-software', MOBILE, browsers.software],
  ]) {
    const context = await gpu.newContext({
      viewport,
      deviceScaleFactor: name.startsWith('mobile') ? 3 : 1,
      reducedMotion: 'reduce',
    });
    await context.addInitScript(() => window.localStorage.setItem('bb_has_session', '1'));
    const page = await context.newPage();
    await mockApi(page, server.base);
    await page.goto(`${server.base}/th/builder`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__bbDebug), null, { timeout: 120_000 });
    await page.evaluate(
      ({ stems, paperId, ribbonId }) =>
        window.__bbDebug.builder.setState({ stems, paperId, ribbonId, history: [] }),
      { stems: SIX, paperId: PAPERS.blush.id, ribbonId: RIBBONS.green.id },
    );
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    out[name] = await page.evaluate(() => window.__bbDebug.measureFps(4000));
    console.log(`  fps ${name}:`, JSON.stringify(out[name]));
    await context.close();
  }
  for (const b of Object.values(browsers)) await b.close();
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, 'fps.json'),
    `${JSON.stringify(out, null, 2)}
`,
  );
  server.stop();
  process.exit(0);
}
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
console.log(`shots → ${outDir}`);
const stats = {};
try {
  for (const shot of selected) await shoot(browser, server.base, shot, outDir);
  writeFileSync(
    join(outDir, 'stats.json'),
    `${JSON.stringify(stats, null, 2)}
`,
  );
} finally {
  await browser.close();
  server.stop();
}
