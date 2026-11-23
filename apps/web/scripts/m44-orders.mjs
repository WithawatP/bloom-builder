// M4.4 items 2 + 5: order cards (status badge) and snapshots on phones, through localhost and the
// LAN IP. A phone cannot reach "localhost" (it is the phone itself), so the LAN pass aborts every
// request to localhost/127.0.0.1, the way a phone would fail on a snapshot URL saved as localhost.
//   node scripts/m44-orders.mjs <tag> <webUrl> <apiUrl> [lanIp] [--create]
// --create first adds three paid orders (mock payment) for the review account in that api's
// database. Screenshots + orders.json to docs/review/<branch>/m4.4/<tag>/ (gitignored).
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [tag = 'after', web = 'http://localhost:3100', api = 'http://localhost:4100', lanIp] =
  process.argv.slice(2).filter((a) => !a.startsWith('--'));
const create = process.argv.includes('--create');
const repo = join(import.meta.dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const out = join(repo, 'docs', 'review', branch, 'm4.4', tag);
mkdirSync(out, { recursive: true });

// One review account in the dev database (matches `pnpm --filter api cleanup:e2e`).
const email = 'presets-screens-m44@example.com';
const password = 'm44-screens-password';

async function call(path, { token, ...init } = {}) {
  const res = await fetch(`${api}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  const body = res.status === 204 ? null : await res.json();
  if (!res.ok)
    throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${JSON.stringify(body)}`);
  return body;
}

if (create) {
  await fetch(`${api}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, name: 'Review', locale: 'th' }),
  });
  const { accessToken: token } = await call('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  let addresses = await call('/me/addresses', { token });
  if (addresses.length === 0) {
    addresses = await call('/me/addresses', {
      token,
      method: 'POST',
      body: JSON.stringify({
        label: 'บ้านแม่',
        recipientName: 'สมศรี ใจดี',
        recipientPhone: '0812345678',
        line1: '99/1 ซอยสุขุมวิท 21',
        subdistrict: 'แขวงคลองเตยเหนือ',
        district: 'เขตวัฒนา',
        province: 'bangkok',
        postcode: '10110',
      }),
    });
  }
  const catalog = await call('/catalog');
  const f = (slug) => catalog.flowers.find((x) => x.slug === slug).id;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const tomorrow = d.toISOString().slice(0, 10);
  const still = (key) =>
    `data:image/webp;base64,${readFileSync(join(import.meta.dirname, '..', 'public', 'hero', `${key}.webp`)).toString('base64')}`;
  for (const [stems, picture] of [
    [
      [
        ['tulip', 1],
        ['rose-pink', 0],
        ['daisy', 3],
      ],
      'tulips-and-roses',
    ],
    [[['tulip-white', 3]], 'white-garden'],
    [
      [
        ['tulip', 3],
        ['rose-pink', 0],
        ['tulip-white', 1],
        ['tulip', 5],
        ['hydrangea', 2],
        ['daisy', 4],
      ],
      'peach-tulips',
    ],
  ]) {
    const order = await call('/checkout', {
      token,
      method: 'POST',
      body: JSON.stringify({
        stems: stems.map(([slug, slot]) => ({ flowerId: f(slug), slot })),
        paperId: catalog.papers[0].id,
        ribbonId: catalog.ribbons[0].id,
        addressId: addresses[0].id,
        deliveryDate: tomorrow,
        deliverySlot: '12-15',
        snapshotImage: still(picture),
      }),
    });
    await call(`/payments/mock/${order.mockPaymentId}/succeed`, { token, method: 'POST' });
    console.log(`created ${order.orderNo}`);
  }
}

const passes = [{ name: 'localhost', base: web }];
if (lanIp) passes.push({ name: 'lan', base: web.replace('localhost', lanIp) });
// The designed placeholder: every snapshot request fails (an unreachable host, a removed file).
passes.push({ name: 'unreachable', base: web });
const sizes = [
  { name: 'mobile-375x812', viewport: { width: 375, height: 812 }, mobile: true },
  { name: 'mobile-390x844', viewport: { width: 390, height: 844 }, mobile: true },
  { name: 'desktop-1440x900', viewport: { width: 1440, height: 900 }, mobile: false },
];
const browser = await chromium.launch();
const results = [];
for (const pass of passes) {
  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: size.viewport,
      deviceScaleFactor: size.mobile ? 2 : 1,
      isMobile: size.mobile,
      hasTouch: size.mobile,
    });
    if (pass.name === 'lan') {
      await context.route(/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/, (route) => route.abort());
    }
    if (pass.name === 'unreachable') {
      await context.route(/\/snapshots\//, (route) => route.abort());
    }
    const page = await context.newPage();
    await page.goto(`${pass.base}/th/login?next=/account/orders`);
    await page.locator('input[type=email]').waitFor({ timeout: 60_000 });
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(password);
    await page.locator('form button[type=submit]').click();
    await page.waitForURL((url) => url.pathname.endsWith('/account/orders'), { timeout: 60_000 });
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.locator('ul[aria-label] li').first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    const cards = await page.evaluate(() =>
      [...document.querySelectorAll('ul[aria-label] li')].slice(0, 6).map((li) => {
        const img = li.querySelector('img');
        const no = [...li.querySelectorAll('span')].find((s) =>
          /^BB-\d{8}-\d{4}$/.test((s.textContent ?? '').trim()),
        );
        const chip = no?.parentElement?.lastElementChild;
        const row = no?.parentElement?.getBoundingClientRect();
        const c = chip?.getBoundingClientRect();
        return {
          orderNo: no?.textContent,
          src: img?.getAttribute('src') ?? null,
          imageLoaded: img ? img.complete && img.naturalWidth > 0 : null,
          placeholder: !!li.querySelector('[data-snapshot-placeholder]'),
          badgeAtRowEnd:
            row && c ? Math.round(row.right - c.right) <= 1 && c.top - row.top <= 4 : null,
        };
      }),
    );
    results.push({ pass: pass.name, size: size.name, cards });
    await page.screenshot({ path: join(out, `${size.name}-5-orders-${pass.name}.png`) });
    if (size.name === 'mobile-375x812') {
      await page.locator('ul[aria-label] li a').first().click();
      await page.waitForURL(/\/account\/orders\/[a-f\d]{24}/);
      await page.waitForTimeout(2000);
      const detail = await page.evaluate(() => {
        const img = document.querySelector('main img');
        return { src: img?.getAttribute('src') ?? null, loaded: img ? img.naturalWidth > 0 : null };
      });
      results.push({ pass: pass.name, size: `${size.name} detail`, detail });
      await page.screenshot({ path: join(out, `${size.name}-5-order-detail-${pass.name}.png`) });
    }
    await context.close();
  }
}
await browser.close();
writeFileSync(join(out, 'orders.json'), `${JSON.stringify(results, null, 2)}\n`);
for (const r of results) {
  if (r.detail) console.log(r.pass, r.size, JSON.stringify(r.detail));
  else
    console.log(
      r.pass,
      r.size,
      r.cards
        .map(
          (c) =>
            `${c.orderNo} img=${c.imageLoaded} ph=${c.placeholder} badgeEnd=${c.badgeAtRowEnd}`,
        )
        .join(' | '),
    );
}
