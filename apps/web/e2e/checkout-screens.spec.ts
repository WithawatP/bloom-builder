import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AuthResponse, CatalogResponse, CheckoutResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { deliveryDates } from '@bloom-builder/shared';
import { expect, type Page, test } from './fixtures';

// Review screenshots of checkout, payment and orders (M4), Thai, desktop and mobile:
//   SCREENS=1 pnpm --filter web e2e checkout-screens
// Saved to docs/review/<branch>/checkout/<project>-*.png (gitignored).
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const out = join(repo, 'docs', 'review', branch, 'checkout');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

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
  const auth = (await (
    await request.post(`${api}/auth/register`, {
      data: { email, password, name: 'ลูกค้ารีวิว', locale: 'th' },
    })
  ).json()) as AuthResponse;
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
    await page.getByRole('combobox', { name: 'ช่วงเวลา' }).selectOption({ label });
  }
}

async function signIn(page: Page, email: string, password: string, next = '/builder') {
  await page.goto(`/th/login?next=${next}`);
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
}

test('checkout review screens', async ({ page, request, api }, info) => {
  test.setTimeout(240_000);
  mkdirSync(out, { recursive: true });
  const shot = (name: string, fullPage = false) =>
    page.screenshot({ path: join(out, `${info.project.name}-${name}.png`), fullPage });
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
  await page.getByRole('button', { name: 'จำลองจ่ายสำเร็จ' }).click();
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
  await page.getByRole('button', { name: 'จำลองจ่ายล้มเหลว' }).click();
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
  await expect(page.getByText('ดอกบางชนิดเหลือไม่พอสำหรับวันส่งนี้')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('5-out-of-stock');
  // Give the rival's stems back.
  for (const id of rivalOrders) {
    await request.post(`${api}/payments/mock/${id}/fail`, { headers: rival.headers });
  }

  // ---- 4. history and detail ----
  await page.goto('/th/orders');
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
