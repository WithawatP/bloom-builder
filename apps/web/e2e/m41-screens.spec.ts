import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AuthResponse, CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext, Locator } from '@playwright/test';
import { expect, type Page, test } from './fixtures';

// Review pack for M4.1 (UI polish after the M4 review), Thai, desktop (1440×900, plus 1280×800 for
// the checkout height) and mobile (375×812):
//   SCREENS=1 SCREENS_TAG=after pnpm --filter web e2e m41-screens
// Saved to docs/review/<branch>/m4.1/<tag>/<project>-*.png, with the checkout page heights in
// heights.json (gitignored). Steps that only exist after M4.1 are skipped softly, so the same spec
// also records the "before" pictures.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const tag = process.env.SCREENS_TAG ?? 'after';
const out = join(repo, 'docs', 'review', branch, 'm4.1', tag);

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

async function register(request: APIRequestContext, api: string, email: string, password: string) {
  const auth = (await (
    await request.post(`${api}/auth/register`, {
      data: { email, password, name: 'ลูกค้ารีวิว', locale: 'th' },
    })
  ).json()) as AuthResponse;
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  await request.post(`${api}/me/addresses`, { headers, data: address });
  return { headers };
}

/** Runs an optional step; a step that does not exist in this version of the UI is skipped. */
async function soft(name: string, step: () => Promise<void>): Promise<void> {
  try {
    await step();
  } catch (error) {
    console.log(`[${tag}] skipped ${name}: ${(error as Error).message.split('\n')[0]}`);
  }
}

function recordHeight(key: string, value: Record<string, number | boolean>) {
  const file = join(out, 'heights.json');
  const all = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)
    : {};
  all[key] = value;
  writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`);
}

async function measure(page: Page, pay: Locator) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  const vh = page.viewportSize()!.height;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const box = await pay.boundingBox();
  return {
    pageHeight: height,
    viewportHeight: vh,
    scrollNeeded: Math.max(0, height - vh),
    payButtonVisible: box !== null && box.y + box.height <= vh,
  };
}

test('M4.1 review screens', async ({ page, request, api }, info) => {
  test.setTimeout(300_000);
  mkdirSync(out, { recursive: true });
  const mobile = info.project.name === 'mobile';
  if (mobile) await page.setViewportSize({ width: 375, height: 812 });
  // The Next.js dev badge sits over the header's top-left corner (the ← button): hide it here.
  await page.context().addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal { display: none !important; }';
      document.head.append(style);
    });
  });
  const shot = (name: string, fullPage = false) =>
    page.screenshot({ path: join(out, `${info.project.name}-${name}.png`), fullPage });
  const stamp = `${info.project.name}-${Date.now()}`;
  const email = `m41-screens-${stamp}@example.com`;
  const password = 'm41-screens-password';
  const me = await register(request, api, email, password);
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const f = (slug: string) => catalog.flowers.find((x) => x.slug === slug)!.id;
  const savePreset = (name: string, stems: [string, number][]) =>
    request.post(`${api}/me/presets`, {
      headers: me.headers,
      data: {
        name,
        stems: stems.map(([slug, slot]) => ({ flowerId: f(slug), slot })),
        paperId: catalog.papers[0]!.id,
        ribbonId: catalog.ribbons[0]!.id,
      },
    });
  await savePreset('ช่อวันเกิดแม่', [
    ['tulip', 3],
    ['rose-pink', 0],
    ['tulip-white', 1],
    ['tulip', 5],
    ['hydrangea', 2],
    ['daisy', 4],
  ]);
  await savePreset('ช่อเล็กให้เพื่อน', [['daisy', 3]]);

  await page.goto('/th/login?next=/builder');
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page).toHaveURL(/\/th\/builder/);

  // ---- 1. builder header (save preset button) ----
  for (const name of ['ทิวลิป', 'กุหลาบชมพู', 'ทิวลิปขาว', 'ไฮเดรนเยีย', 'เดซี่', 'ทิวลิป']) {
    await page.getByRole('button', { name: new RegExp(`^เพิ่ม${name} ฿`) }).click();
  }
  await page.waitForTimeout(2000); // flights land
  await shot('1-builder');

  // ---- 6. account menu (builder) ----
  await soft('account menu on builder', async () => {
    await page.getByRole('button', { name: /^บัญชี/ }).click({ timeout: 3000 });
    await page.waitForTimeout(400);
    await shot('6-account-menu-builder');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  // ---- 2. preset cards ----
  await page.getByRole('button', { name: 'Preset', exact: true }).first().click();
  await expect(page.getByRole('article', { name: 'ช่อวันเกิดแม่' })).toBeVisible();
  await page.waitForTimeout(600);
  await shot('2-builder-presets');
  await page.goto('/th/account/presets');
  await expect(page.getByRole('article', { name: 'ช่อวันเกิดแม่' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('2-account-presets');

  // ---- 3/4. checkout ----
  await page.goto('/th/builder');
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await page.getByLabel('ข้อความบนการ์ด').fill('สุขสันต์วันเกิดนะคะแม่ รักแม่ที่สุด');
  await page.waitForTimeout(600);
  const pay = page.getByRole('button', { name: /^ชำระเงิน ฿/ }).first();
  const payVisible = mobile ? page.getByRole('button', { name: /^ชำระเงิน ฿/ }).last() : pay;

  // Nothing picked yet for the time slot: press pay and show what is missing.
  await pay.click();
  await page.waitForTimeout(500);
  await shot('3-checkout-missing');
  await soft('missing list → focus', async () => {
    await page
      .getByRole('button', { name: 'ยังไม่ได้เลือกช่วงเวลาจัดส่ง' })
      .first()
      .click({ timeout: 3000 });
    await page.waitForTimeout(600);
    await shot('3-checkout-missing-focus');
    if (mobile) await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  // Pick the slot.
  if (mobile) {
    await soft('date sheet', async () => {
      await page.getByRole('button', { name: /เลือกวันและเวลาจัดส่ง/ }).click({ timeout: 3000 });
      const sheet = page.getByRole('dialog');
      await expect(sheet).toBeVisible();
      await sheet.getByRole('radio').nth(1).click();
      await sheet.getByRole('radio', { name: '12:00–15:00' }).click();
      await page.waitForTimeout(500);
      await shot('4-date-sheet');
      await sheet.getByRole('button', { name: 'ยืนยัน' }).click();
      await page.waitForTimeout(500);
    });
  }
  await soft('slot radio (before)', async () => {
    await page.getByRole('radio', { name: '12:00–15:00' }).click({ timeout: 2000 });
  });
  if (!mobile) {
    await soft('slot select (after)', async () => {
      await page
        .getByRole('combobox', { name: 'ช่วงเวลา' })
        .selectOption('12-15', { timeout: 2000 });
    });
  }
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await shot('3-checkout');
  await shot('3-checkout-full', true);
  recordHeight(
    `${info.project.name}-${page.viewportSize()!.width}x${page.viewportSize()!.height}`,
    await measure(page, payVisible),
  );
  if (mobile) {
    await soft('expand flower list', async () => {
      await page
        .getByRole('button', { name: /^ดูทั้งหมด/ })
        .first()
        .click({ timeout: 2000 });
      await page.waitForTimeout(300);
      await shot('4-flowers-expanded', true);
      await page
        .getByRole('button', { name: /^ย่อรายการ/ })
        .first()
        .click({ timeout: 2000 });
    });
  } else {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(500);
    await shot('3-checkout-1280');
    recordHeight('desktop-1280x800', await measure(page, pay));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
  }

  // ---- 6/7. account menu + back button on an ordinary page ----
  await soft('account menu', async () => {
    await page.getByRole('button', { name: /^บัญชี/ }).click({ timeout: 3000 });
    await page.waitForTimeout(400);
    await shot('6-account-menu');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });
  if (mobile) {
    await soft('back button', async () => {
      await expect(page.getByRole('button', { name: 'ย้อนกลับ' }).first()).toBeVisible({
        timeout: 2000,
      });
      await page.screenshot({
        path: join(out, `${info.project.name}-7-back-button.png`),
        clip: { x: 0, y: 0, width: 375, height: 140 },
      });
    });
  }

  // ---- 5. payment → success → detail ----
  await payVisible.click();
  await expect(page.getByRole('img', { name: /QR ทดสอบ/ })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('5-payment');
  await shot('5-payment-full', true);
  await page.getByRole('button', { name: 'จำลองจ่ายสำเร็จ' }).click();
  await expect(page.getByRole('heading', { name: 'สั่งซื้อสำเร็จ' })).toBeVisible();
  await page.waitForTimeout(500);
  await shot('5-success');
  await shot('5-success-full', true);
  const paidUrl = page.url();

  // Expired: one stem, then a failed payment.
  await page.goto('/th/builder');
  await page.getByRole('button', { name: /^เพิ่มทิวลิป ฿/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await soft('slot radio (before)', async () => {
    await page.getByRole('radio', { name: '09:00–12:00' }).click({ timeout: 2000 });
  });
  if (mobile) {
    await soft('slot sheet (after)', async () => {
      await page.getByRole('button', { name: /เลือกวันและเวลาจัดส่ง/ }).click({ timeout: 2000 });
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('radio', { name: '09:00–12:00' }).click();
      await sheet.getByRole('button', { name: 'ยืนยัน' }).click();
    });
  } else {
    await soft('slot select (after)', async () => {
      await page
        .getByRole('combobox', { name: 'ช่วงเวลา' })
        .selectOption('09-12', { timeout: 2000 });
    });
  }
  await page
    .getByRole('button', { name: /^ชำระเงิน ฿/ })
    .last()
    .click();
  await page.getByRole('button', { name: 'จำลองจ่ายล้มเหลว' }).click();
  await expect(page.getByRole('heading', { name: 'ชำระเงินไม่สำเร็จ' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('5-expired');

  await page.goto(paidUrl);
  await expect(page.getByRole('heading', { name: /BB-/ }).first()).toBeVisible();
  await page.waitForTimeout(500);
  await shot('5-order-detail');
  await shot('5-order-detail-full', true);
  await soft('order detail flowers expanded', async () => {
    await page
      .getByRole('button', { name: /^ดูทั้งหมด/ })
      .first()
      .click({ timeout: 2000 });
    await page.waitForTimeout(300);
    await shot('5-order-detail-expanded', true);
  });

  // ---- 7. ← without in-app history (a fresh tab): order → /orders → /builder ----
  if (mobile) {
    await soft('back fallback', async () => {
      const tab = await page.context().newPage();
      await tab.setViewportSize({ width: 375, height: 812 });
      await tab.goto(paidUrl);
      await expect(tab.getByRole('heading', { name: /BB-/ }).first()).toBeVisible();
      await tab.getByRole('button', { name: 'ย้อนกลับ' }).click({ timeout: 10_000 });
      await expect(tab).toHaveURL(/\/th\/orders$/);
      await tab.getByRole('button', { name: 'ย้อนกลับ' }).click({ timeout: 10_000 });
      await expect(tab).toHaveURL(/\/th\/builder$/);
      await tab.waitForTimeout(1500);
      await tab.screenshot({
        path: join(out, `${info.project.name}-7-back-button-builder.png`),
        clip: { x: 0, y: 0, width: 375, height: 140 },
      });
      console.log(`[${tag}] back fallback ok: order → /orders → /builder`);
      await tab.close();
    });
  }

  // ---- 8. profile ----
  await page.goto('/th/account/profile');
  await expect(page.getByRole('heading', { name: 'เปลี่ยนรหัสผ่าน' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('8-profile');
  await shot('8-profile-full', true);
});
