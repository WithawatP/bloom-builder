import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AuthResponse, CatalogResponse, CheckoutResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { deliveryDates } from '@bloom-builder/shared';
import { DEV_API_URL, seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';
import { signUp } from './accounts';
import { simulateScan } from './checkout-flow';
import { chooseOption } from './select';

// The review pack: one set of screenshots for every round (replaces the per-round mNN-screens
// specs and scripts). Thai, desktop (1440×900) and mobile (Pixel 7), saved to
// docs/review/<branch>/screens/<area>/<project>-<n>-<name>.png (gitignored):
//   SCREENS=1 pnpm --filter web e2e screens               every area
//   SCREENS=1 pnpm --filter web e2e screens -g admin      one area (home, presets, checkout, admin)
//   SCREENS=1 pnpm --filter web e2e screens -g m5.1       the M5.1 round → docs/review/<branch>/m5.1/
// The 3D builder close-ups (lighting, layout, fps) are `pnpm shots` (scripts/shots.mjs).
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'screens');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

/** `shot('1-name', fullPage?)` → docs/review/<branch>/screens/<area>/<project>-1-name.png */
function shooter(page: Page, area: string, project: string) {
  const dir = join(root, area);
  mkdirSync(dir, { recursive: true });
  return (name: string, fullPage = false) =>
    page.screenshot({ path: join(dir, `${project}-${name}.png`), fullPage });
}

const address = {
  label: 'บ้านแม่',
  recipientName: 'สมศรี ใจดี',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok',
  postcode: '10110',
};

/** Header-only PNG: enough for the api's snapshot check. */
const PNG =
  'data:image/png;base64,' +
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
    Buffer.from('IHDR'),
    Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0, 0, 0, 0, 0]),
  ]).toString('base64');

async function register(request: APIRequestContext, api: string, email: string, password: string) {
  const auth = await signUp(request, api, { email, password, name: 'ลูกค้ารีวิว', locale: 'th' });
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  const addresses = (await (
    await request.post(`${api}/me/addresses`, { headers, data: address })
  ).json()) as { id: string }[];
  return { headers, addressId: addresses[0]!.id };
}

/** Time slot: a dropdown on desktop, the date-and-time sheet on phones (M4.1). */
async function pickSlot(page: Page, label: string, mobile: boolean) {
  if (mobile) {
    await page.getByRole('button', { name: /เลือกวันและเวลาจัดส่ง|วันและเวลาจัดส่ง/ }).click();
    const sheet = page.getByRole('dialog', { name: 'วันและเวลาจัดส่ง' });
    await sheet.getByRole('radio', { name: label }).click();
    await sheet.getByRole('button', { name: 'ยืนยัน' }).click();
  } else {
    await chooseOption(page.getByRole('combobox', { name: 'ช่วงเวลา' }), { label });
  }
}

async function signIn(page: Page, email: string, password: string, next = '/builder') {
  await page.goto(`/th/login?next=${next}`);
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
}

test('checkout', async ({ page, request, api }, info) => {
  test.setTimeout(240_000);
  const shot = shooter(page, 'checkout', info.project.name);
  const stamp = `${info.project.name}-${Date.now()}`;
  const email = `checkout-screens-${stamp}@example.com`;
  const password = 'checkout-screens-password';
  const me = await register(request, api, email, password);
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const bySlug = (slug: string) => catalog.flowers.find((f) => f.slug === slug)!;

  // A preset to order from later.
  await request.post(`${api}/me/presets`, {
    headers: me.headers,
    data: {
      name: 'ช่อวันเกิดแม่',
      stems: [
        { flowerId: bySlug('tulip').id, slot: 3 },
        { flowerId: bySlug('rose-pink').id, slot: 0 },
        { flowerId: bySlug('tulip-white').id, slot: 1 },
      ],
      paperId: catalog.papers[0]!.id,
      ribbonId: catalog.ribbons[0]!.id,
    },
  });

  // ---- 1. checkout → mock QR → success ----
  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/th\/builder/);
  await page.getByRole('button', { name: /^เพิ่มทิวลิป ฿/ }).click();
  await page.getByRole('button', { name: /^เพิ่มทิวลิป ฿/ }).click();
  await page.getByRole('button', { name: /^เพิ่มกุหลาบชมพู ฿/ }).click();
  await page.waitForTimeout(1800); // flights land
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await pickSlot(page, '12:00–15:00', info.project.name === 'mobile');
  await page.getByLabel('ข้อความบนการ์ด').fill('สุขสันต์วันเกิดนะคะแม่ รักแม่ที่สุด');
  await page.waitForTimeout(400);
  await shot('1-checkout');
  await shot('1-checkout-full', true);

  await page
    .getByRole('button', { name: /^ชำระเงิน ฿/ })
    .first()
    .click();
  await expect(page.getByRole('img', { name: /QR ทดสอบ/ })).toBeVisible();
  await shot('2-mock-qr');
  await simulateScan(page, 'success', /^จำลองการสแกน/);
  await expect(page.getByRole('heading', { name: 'สั่งซื้อสำเร็จ' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('3-success', true);
  const paidUrl = page.url();

  // ---- 2. failure → expired ----
  await page.goto('/th/builder');
  await page.getByRole('button', { name: /^เพิ่มทิวลิป ฿/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await pickSlot(page, '09:00–12:00', info.project.name === 'mobile');
  await page
    .getByRole('button', { name: /^ชำระเงิน ฿/ })
    .first()
    .click();
  await simulateScan(page, 'failure', /^จำลองการสแกน/);
  await expect(page.getByRole('heading', { name: 'ชำระเงินไม่สำเร็จ' })).toBeVisible();
  await shot('4-expired');

  // ---- 3. 409: someone else takes the stems while we are at checkout ----
  // Desktop and mobile run in parallel: each drains a different flower.
  const scarce = catalog.flowers
    .filter((f) => f.sellableStock >= 3)
    .at(info.project.name === 'mobile' ? -2 : -1)!;
  await page.goto('/th/builder');
  // Clear what is left from the failed attempt, then two of the scarce flower.
  await page.getByRole('button', { name: new RegExp(`^เพิ่ม${scarce.name.th} ฿`) }).click();
  await page.getByRole('button', { name: new RegExp(`^เพิ่ม${scarce.name.th} ฿`) }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await pickSlot(page, '15:00–18:00', info.project.name === 'mobile');

  const rival = await register(request, api, `checkout-rival-${stamp}@example.com`, password);
  const rivalOrders: string[] = [];
  const left = async () =>
    ((await (await request.get(`${api}/catalog`)).json()) as CatalogResponse).flowers.find(
      (f) => f.id === scarce.id,
    )!.sellableStock;
  for (let remaining = await left(); remaining > 1; remaining = await left()) {
    const take = Math.min(6, remaining - 1);
    const res = (await (
      await request.post(`${api}/checkout`, {
        headers: rival.headers,
        data: {
          stems: Array.from({ length: take }, (_, slot) => ({ flowerId: scarce.id, slot })),
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
          addressId: rival.addressId,
          deliveryDate: deliveryDates()[0],
          deliverySlot: '09-12',
          snapshotImage: PNG,
        },
      })
    ).json()) as CheckoutResponse;
    rivalOrders.push(res.mockPaymentId!);
  }
  await page
    .getByRole('button', { name: /^ชำระเงิน ฿/ })
    .first()
    .click();
  // The message is in the problems list, the summary card and the phone bar; which ones show
  // depends on the layout, so take the first visible one.
  await expect(
    page.getByText('ดอกบางชนิดเหลือไม่พอสำหรับวันส่งนี้').filter({ visible: true }).first(),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('5-out-of-stock');
  // Give the rival's stems back.
  for (const id of rivalOrders) {
    await request.post(`${api}/payments/mock/${id}/fail`, { headers: rival.headers });
  }

  // ---- 4. history and detail ----
  await page.goto('/th/account/orders');
  await expect(page.getByRole('link', { name: /BB-/ }).first()).toBeVisible();
  await page.waitForTimeout(300);
  await shot('6-orders');
  await page.goto(paidUrl);
  await expect(page.getByRole('heading', { name: /^คำสั่งซื้อ BB-/ })).toBeVisible();
  await page.waitForTimeout(300);
  await shot('7-order-detail', true);

  // ---- 5. order straight from a preset ----
  await page.goto('/th/account/presets');
  await expect(page.getByRole('article', { name: 'ช่อวันเกิดแม่' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('8-account-presets-order');
  await page.goto('/th/builder');
  await page.getByRole('button', { name: 'Preset', exact: true }).first().click();
  await expect(page.getByRole('article', { name: 'ช่อวันเกิดแม่' })).toBeVisible();
  await page.waitForTimeout(500);
  await shot('9-builder-presets-order');
  await page
    .getByRole('article', { name: 'ช่อวันเกิดแม่' })
    .getByRole('button', { name: 'สั่ง “ช่อวันเกิดแม่”' })
    .click();
  // The bouquet in progress is not empty, so the builder asks before replacing it.
  const confirm = page.getByRole('dialog');
  if (await confirm.isVisible().catch(() => false)) {
    await confirm.getByRole('button').last().click();
  }
  await expect(page).toHaveURL(/\/th\/checkout/, { timeout: 15_000 });
  await expect(page.getByText('ทิวลิปขาว ×1')).toBeVisible();
  await page.waitForTimeout(400);
  await shot('10-checkout-from-preset');
});

// ---- presets ----
test('presets', async ({ page, request, api: API }, info) => {
  const shot = shooter(page, 'presets', info.project.name);
  const email = `presets-screens-${info.project.name}-${Date.now()}@example.com`;
  const password = 'presets-screens-password';
  const auth = await signUp(request, API, { email, password, name: 'ลูกค้ารีวิว', locale: 'th' });
  const catalog = (await (await request.get(`${API}/catalog`)).json()) as CatalogResponse;
  const f = (slug: string) => catalog.flowers.find((x) => x.slug === slug)!.id;
  const save = (name: string, stems: { slug: string; slot: number }[]) =>
    request.post(`${API}/me/presets`, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
      data: {
        name,
        stems: stems.map((s) => ({ flowerId: f(s.slug), slot: s.slot })),
        paperId: catalog.papers[0]!.id,
        ribbonId: catalog.ribbons[0]!.id,
      },
    });
  await save('ช่อเล็กให้เพื่อน', [{ slug: 'daisy', slot: 3 }]);
  await save('ช่อลิลลี่ขาว', [
    { slug: 'lily', slot: 3 },
    { slug: 'lily', slot: 0 },
    { slug: 'tulip-white', slot: 1 },
  ]);
  await save('ช่อวันเกิดแม่', [
    { slug: 'tulip', slot: 3 },
    { slug: 'rose-pink', slot: 0 },
    { slug: 'tulip-white', slot: 1 },
    { slug: 'tulip', slot: 5 },
    { slug: 'hydrangea', slot: 2 },
  ]);

  await page.goto('/th/login?next=/builder');
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page).toHaveURL(/\/th\/builder/);
  await page.getByRole('button', { name: /^เพิ่มทิวลิป ฿/ }).click();
  await page.getByRole('button', { name: /^เพิ่มกุหลาบชมพู ฿/ }).click();
  await page.waitForTimeout(1500);
  await shot('1-builder-chip');

  await page.getByRole('button', { name: 'บันทึกช่อนี้เป็น Preset' }).click();
  await expect(page.getByRole('dialog', { name: 'บันทึกช่อนี้' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('2-save-modal');
  await page.getByRole('button', { name: 'ยกเลิก' }).click();

  await page.getByRole('button', { name: 'Preset', exact: true }).first().click();
  await expect(page.getByRole('article', { name: 'ช่อลิลลี่ขาว' })).toBeVisible();
  await page.waitForTimeout(600);
  await shot('3-presets-tab');
  await page
    .getByRole('article', { name: 'ช่อลิลลี่ขาว' })
    .getByRole('button', { name: /ตัวเลือกเพิ่มเติม/ })
    .click();
  await page.waitForTimeout(300);
  await shot('4-card-menu');
  await page.keyboard.press('Escape');

  await page
    .getByRole('article', { name: 'ช่อลิลลี่ขาว' })
    .getByRole('button', { name: 'เปิด' })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot('5-load-confirm');
  await page.getByRole('dialog').getByRole('button', { name: 'เปิด' }).click();
  await page.waitForTimeout(700);
  await shot('6-loaded-skipped');

  await page.goto('/th/account/presets');
  await expect(page.getByRole('article', { name: 'ช่อวันเกิดแม่' })).toBeVisible();
  await page.waitForTimeout(600);
  await shot('7-account-presets', true);
});

// ---- home: the hero fits the first screen in th and en (docs/SPEC.md §8, M4.4) ----
test('home', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sizes are set here; runs once');
  const dir = join(root, 'home');
  mkdirSync(dir, { recursive: true });
  const sizes = [
    { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false },
    { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
    { name: 'mobile-375x812', width: 375, height: 812, mobile: true },
    { name: 'mobile-390x844', width: 390, height: 844, mobile: true },
  ];
  const results: Record<string, unknown>[] = [];
  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.mobile ? 2 : 1,
      isMobile: size.mobile,
      hasTouch: size.mobile,
    });
    const page = await context.newPage();
    for (const locale of ['th', 'en']) {
      await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const rules = document.querySelector('ul[aria-label]');
        const h1 = document.querySelector('h1');
        const lines = (el: Element | null) =>
          el
            ? Math.round(
                el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
              )
            : 0;
        return {
          viewport: innerHeight,
          scrollHeight: document.documentElement.scrollHeight,
          rulesBottom: Math.round(rules?.getBoundingClientRect().bottom ?? 0),
          titleLines: lines(h1),
          leadLines: lines(document.querySelector('h1 + p')),
        };
      });
      results.push({
        size: size.name,
        locale,
        fits: m.rulesBottom <= m.viewport && m.scrollHeight <= m.viewport,
        ...m,
      });
      await page.screenshot({ path: join(dir, `${size.name}-hero-${locale}.png`) });
    }
    await context.close();
  }
  writeFileSync(
    join(dir, 'hero-fit.json'),
    `${JSON.stringify(results, null, 2)}
`,
  );
});

// ---- admin: every back-office page on desktop, the busiest ones on a phone, the print sheet ----
test('admin', async ({ page, request, api }, info) => {
  test.setTimeout(240_000);
  const mobile = info.project.name === 'mobile';
  const shot = shooter(page, 'admin', info.project.name);
  const admin = seedAdmin();
  const auth = (await (
    await request.post(`${api}/auth/login`, { data: admin })
  ).json()) as AuthResponse;
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  const get = async <T>(path: string) =>
    (await (await request.get(`${api}${path}`, { headers })).json()) as T;
  const orders = await get<{ items: { id: string; status: string }[] }>('/admin/orders');
  const refunds = await get<{ items: { id: string }[] }>('/admin/orders?needsRefund=true');
  const flowers = await get<{ id: string; slug: string }[]>('/admin/flowers');
  const customers = await get<{ items: { id: string; orderCount: number }[] }>(
    '/admin/customers?sort=orders_desc',
  );
  const order = orders.items.find((o) => o.status === 'paid') ?? orders.items[0]!;

  await page.goto('/th/login?next=/admin');
  await page.getByLabel('อีเมล').fill(admin.email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  await expect(page.getByRole('heading', { name: 'แดชบอร์ด' })).toBeVisible();

  const pages: [string, string][] = [
    ['1-dashboard', '/th/admin'],
    ['2-orders', '/th/admin/orders'],
    ['3-order', `/th/admin/orders/${order.id}`],
    ...(refunds.items[0]
      ? ([['4-order-refund', `/th/admin/orders/${refunds.items[0].id}`]] as [string, string][])
      : []),
    ['5-flowers', '/th/admin/flowers'],
    ['6-flower-lots', `/th/admin/flowers/${flowers.find((f) => f.slug === 'tulip')!.id}`],
    ['7-options', '/th/admin/options'],
    ['8-customers', '/th/admin/customers'],
    ['9-customer', `/th/admin/customers/${customers.items[0]!.id}`],
    ['10-presets', '/th/admin/presets'],
    ['11-delivery', '/th/admin/delivery'],
  ];
  const onPhone = new Set(['1-dashboard', '2-orders', '3-order', '6-flower-lots']);
  for (const [name, path] of pages) {
    if (mobile && !onPhone.has(name)) continue;
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.waitForTimeout(500);
    await shot(name, true);
  }

  if (mobile) {
    await page.goto('/th/admin');
    await page.getByRole('button', { name: 'เปิดเมนู' }).click();
    await page.waitForTimeout(500);
    await shot('12-menu-sheet');
    return;
  }

  // Order detail: the 3D view and the cancel dialog.
  await page.goto(`/th/admin/orders/${order.id}`);
  await page.getByRole('button', { name: 'ดูแบบ 3D' }).click();
  await page.waitForTimeout(4000);
  await shot('13-order-3d');
  if (order.status === 'paid') {
    await page.getByRole('button', { name: 'ยกเลิกคำสั่งซื้อ' }).click();
    await page.waitForTimeout(400);
    await shot('14-cancel-dialog');
    await page.keyboard.press('Escape');
  }
  // Receive-lot and write-off dialogs.
  await page.goto(pages.find(([n]) => n === '6-flower-lots')![1]);
  await page.getByRole('button', { name: 'รับล็อตใหม่' }).click();
  await page.waitForTimeout(400);
  await shot('15-receive-lot');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'ตัดของเสีย' }).last().click();
  await page.waitForTimeout(400);
  await shot('16-write-off');
  await page.keyboard.press('Escape');

  // The arrangement sheet, on screen and as printed (A4 PDF + the print-media picture).
  await page.goto(`/th/admin/orders/${order.id}/print`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await shot('17-print-screen', true);
  await page.emulateMedia({ media: 'print' });
  await shot('18-print-media', true);
  await page.pdf({ path: join(root, 'admin', 'arrangement-sheet.pdf'), format: 'A4' });
  await page.emulateMedia({ media: 'screen' });
});

// ---- M5.1 review pack → docs/review/<branch>/m5.1/<area>/ (`-g m5.1`; one area: `-g "m5.1 admin"`) ----
const round = join(repo, 'docs', 'review', branch, 'm5.1');

/** `shot('name', fullPage?)` → docs/review/<branch>/m5.1/<area>/<name>.png */
function roundShooter(page: Page, area: string) {
  const dir = join(round, area);
  mkdirSync(dir, { recursive: true });
  return async (name: string, fullPage = false) => {
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.screenshot({ path: join(dir, `${name}.png`), fullPage });
  };
}

async function adminSignIn(page: Page, next = '/admin') {
  const admin = seedAdmin();
  await page.goto(`/th/login?next=${next}`);
  await page.getByLabel('อีเมล').fill(admin.email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  await page.waitForLoadState('networkidle');
}

/** A fresh paid order (mock) on the e2e api, for the status dialogs. */
async function freshPaidOrder(request: APIRequestContext, api: string, tag: string) {
  const me = await register(request, api, `m51-${tag}-${Date.now()}@example.com`, 'm51-password');
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const inStock = catalog.flowers.filter((f) => f.sellableStock >= 3);
  const res = (await (
    await request.post(`${api}/checkout`, {
      headers: me.headers,
      data: {
        stems: [
          { flowerId: inStock[0]!.id, slot: 3 },
          { flowerId: inStock[1]!.id, slot: 0 },
          { flowerId: inStock[0]!.id, slot: 1 },
        ],
        paperId: catalog.papers[0]!.id,
        ribbonId: catalog.ribbons[0]!.id,
        addressId: me.addressId,
        deliveryDate: deliveryDates()[1],
        deliverySlot: '12-15',
        snapshotImage: PNG,
      },
    })
  ).json()) as CheckoutResponse;
  await request.post(`${api}/payments/mock/${res.mockPaymentId}/succeed`, {
    headers: me.headers,
  });
  return res;
}

test('m5.1 status', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop + one iPad size, from the desktop project');
  test.setTimeout(180_000);
  const shot = roundShooter(page, 'status');
  const order = await freshPaidOrder(request, api, 'status');
  await adminSignIn(page, `/admin/orders/${order.orderId}`);
  await page.goto(`/th/admin/orders/${order.orderId}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(order.orderNo);

  // 1. Step forward: always confirmed "จาก → เป็น".
  await page.getByRole('button', { name: 'เริ่มจัดช่อ' }).click();
  await page.waitForTimeout(400);
  await shot('1-confirm-step');
  await page
    .getByRole('dialog', { name: `เปลี่ยนสถานะ ${order.orderNo}?` })
    .getByRole('button', { name: 'เริ่มจัดช่อ' })
    .click();
  await page.getByRole('button', { name: 'ส่งออกแล้ว' }).click();
  await page
    .getByRole('dialog', { name: `เปลี่ยนสถานะ ${order.orderNo}?` })
    .getByRole('button', { name: 'ส่งออกแล้ว' })
    .click();
  await expect(page.getByRole('button', { name: 'ส่งถึงแล้ว' })).toBeVisible();

  // 2. ⋯ → แก้ไขสถานะ: the menu, the dialog (reason required), the timeline after.
  await page.getByRole('button', { name: 'เพิ่มเติม' }).click();
  await page.waitForTimeout(300);
  await shot('2-more-menu');
  await page.getByRole('menuitem', { name: 'แก้ไขสถานะ' }).click();
  const revert = page.getByRole('dialog', { name: `แก้ไขสถานะ ${order.orderNo}` });
  await revert.getByRole('button', { name: /^ย้อนเป็น/ }).click();
  await revert.getByLabel('เหตุผล').fill('กดผิด รถยังไม่ออกจากร้าน');
  await page.waitForTimeout(300);
  await shot('3-revert-dialog');
  await revert.getByRole('button', { name: /^ย้อนเป็น/ }).click();
  await expect(page.getByRole('button', { name: 'ส่งออกแล้ว' })).toBeVisible();
  await page.waitForTimeout(500);
  await shot('4-timeline-with-revert', true);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForTimeout(500);
  await shot('5-ipad-portrait-order', true);
});

test('m5.1 zone', async ({ page, request, api }, info) => {
  test.setTimeout(180_000);
  const mobile = info.project.name === 'mobile';
  const shot = roundShooter(page, 'zone');
  const project = info.project.name;
  // Pathum Thani paused in this browser's catalog only (the shared test database keeps it open).
  await page.route(`${DEV_API_URL}/catalog`, async (route) => {
    const res = await route.fetch({ url: `${api}/catalog` });
    const catalog = (await res.json()) as CatalogResponse;
    await route.fulfill({
      response: res,
      json: {
        ...catalog,
        deliveryZones: catalog.deliveryZones.filter((z) => z.province !== 'pathum_thani'),
      },
    });
  });
  const email = `m51-zone-${project}-${Date.now()}@example.com`;
  const auth = await signUp(request, api, {
    email,
    password: 'm51-password',
    name: 'ลูกค้ารีวิว',
    locale: 'th',
  });
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  await request.post(`${api}/me/addresses`, {
    headers,
    data: {
      label: 'คอนโด',
      recipientName: 'สมหญิง ใจดี',
      recipientPhone: '0898765432',
      line1: '88 ถนนพหลโยธิน',
      subdistrict: 'ตำบลคลองหนึ่ง',
      district: 'อำเภอคลองหลวง',
      province: 'pathum_thani',
      postcode: '12120',
    },
  });
  await request.post(`${api}/me/addresses`, { headers, data: address });

  await signIn(page, email, 'm51-password');
  await expect(page).toHaveURL(/\/th\/builder/);
  await page.getByRole('button', { name: /^เพิ่มทิวลิป ฿/ }).click();
  await page.getByRole('button', { name: /^เพิ่มกุหลาบชมพู ฿/ }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await page.waitForTimeout(600);
  await shot(`${project}-1-default-not-picked`);

  const card = page.getByRole('region', { name: 'ส่งถึง' });
  await card.getByRole('button', { name: 'เลือกที่อยู่' }).click();
  await page.waitForTimeout(400);
  await shot(`${project}-2-picker-marks-paused`);
  await page.getByRole('dialog', { name: 'เลือกที่อยู่จัดส่ง' }).getByText('คอนโด').click();
  await pickSlot(page, '12:00–15:00', mobile);
  await page.waitForTimeout(600);
  await shot(`${project}-3-paused-under-card-and-pay`);
  if (!mobile) await shot(`${project}-3-paused-full`, true);
});

test('m5.1 admin', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'every size from the desktop project');
  test.setTimeout(420_000);
  const shot = roundShooter(page, 'admin');
  await adminSignIn(page);
  const sizes: [string, number, number][] = [
    ['ipad-820x1180', 820, 1180],
    ['ipad-1180x820', 1180, 820],
    ['ipad-1024x1366', 1024, 1366],
    ['phone-390x844', 390, 844],
  ];
  // Ids for the detail pages, from the list pages themselves.
  await page.goto('/th/admin/orders');
  const orderHref = await page.locator('a[href*="/admin/orders/"]').first().getAttribute('href');
  await page.goto('/th/admin/flowers');
  const flowerHref = await page.locator('a[href*="/admin/flowers/"]').first().getAttribute('href');
  await page.goto('/th/admin/customers?sort=orders_desc');
  const customerHref = await page
    .locator('a[href*="/admin/customers/"]')
    .first()
    .getAttribute('href');
  const pages: [string, string][] = [
    ['1-dashboard', '/th/admin'],
    ['2-orders', '/th/admin/orders'],
    ['3-order', orderHref!],
    ['4-flowers', '/th/admin/flowers'],
    ['5-flower-lots', flowerHref!],
    ['6-options', '/th/admin/options'],
    ['7-customers', '/th/admin/customers'],
    ['8-customer', customerHref!],
    ['9-presets', '/th/admin/presets'],
    ['10-delivery', '/th/admin/delivery'],
  ];
  for (const [size, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const [name, path] of pages) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(400);
      await shot(`${size}-${name}`);
    }
    if (size === 'ipad-820x1180') {
      // The rail tooltip (keyboard focus) and a form dialog.
      await page.goto('/th/admin/orders');
      await page.getByRole('link', { name: 'ดอกไม้และสต็อก' }).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await page.waitForTimeout(300);
      await shot(`${size}-11-rail-tooltip`);
      await page.goto(flowerHref!);
      await page.getByRole('button', { name: 'รับล็อตใหม่' }).click();
      await page.waitForTimeout(400);
      await shot(`${size}-12-receive-lot-dialog`);
    }
  }
});

test('m5.1 guest', async ({ page, request, api }, info) => {
  test.setTimeout(180_000);
  const project = info.project.name;
  const shot = roundShooter(page, 'guest');
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const tulip = catalog.flowers.find((f) => f.slug === 'tulip')!;
  await page.goto('/th/builder');
  await expect(page.getByRole('link', { name: 'เข้าสู่ระบบ' }).first()).toBeVisible();
  const add = page.getByRole('button', { name: new RegExp(`^เพิ่ม${tulip.name.th} ฿`) });
  await add.click();
  await add.click();
  await page.getByRole('button', { name: /^เพิ่มกุหลาบชมพู ฿/ }).click();
  await page.waitForTimeout(1800);
  await shot(`${project}-1-guest-builder`);
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await page.waitForTimeout(500);
  await shot(`${project}-2-order-sheet`);
  await page.getByRole('button', { name: 'จัดช่อต่อก่อน' }).click();
  await page.getByTestId('preset-save').click();
  await page.waitForTimeout(500);
  await shot(`${project}-3-save-sheet`);
  await page.getByRole('button', { name: 'จัดช่อต่อก่อน' }).click();
  await page
    .getByRole('navigation', { name: 'หมวด' })
    .getByRole('button', { name: 'Preset' })
    .click();
  await page.waitForTimeout(500);
  await shot(`${project}-4-presets-sheet`);
});
