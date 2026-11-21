import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AuthResponse, CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { expect, type Page, test } from './fixtures';

// Review pack for M4.2 (fixes after the M4.1 review + the 3D hero), Thai, desktop (1440×900) and
// mobile (375×812):
//   SCREENS=1 SCREENS_TAG=after pnpm --filter web e2e m42-screens
// Saved to docs/review/<branch>/m4.2/<tag>/<project>-<item>-*.png (gitignored). Steps that only
// exist after M4.2 are skipped softly, so the same spec also records the "before" pictures.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const tag = process.env.SCREENS_TAG ?? 'after';
const out = join(repo, 'docs', 'review', branch, 'm4.2', tag);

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
  await request.post(`${api}/me/addresses`, {
    headers,
    data: { ...address, label: 'ที่ทำงาน', line1: '1 อาคารสาทรทาวเวอร์ ชั้น 12' },
  });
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

test('M4.2 review screens', async ({ page, request, api }, info) => {
  test.setTimeout(300_000);
  mkdirSync(out, { recursive: true });
  const mobile = info.project.name === 'mobile';
  if (mobile) await page.setViewportSize({ width: 375, height: 812 });
  await page.context().addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal { display: none !important; }';
      document.head.append(style);
    });
  });
  const shot = (name: string, fullPage = false) =>
    page.screenshot({ path: join(out, `${info.project.name}-${name}.png`), fullPage });

  // ---- 7. home hero: still image first, then the 3D scene ----
  await page.goto('/th');
  await page.waitForTimeout(150);
  await shot('7-home-loading');
  await soft('hero 3D', async () => {
    await expect(page.locator('[data-hero-scene="ready"]')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1200);
  });
  await page.waitForTimeout(800);
  await shot('7-home');
  await soft('shuffle', async () => {
    await page.getByRole('button', { name: 'สุ่มช่อ' }).click({ timeout: 2000 });
    await page.waitForTimeout(1500);
    await shot('7-home-shuffled');
  });

  const stamp = `${info.project.name}-${Date.now()}`;
  const email = `m42-screens-${stamp}@example.com`;
  const password = 'm42-screens-password';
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

  // ---- 8. builder card row (phones): arrow at the right edge, gone at the end ----
  for (const name of ['ทิวลิป', 'กุหลาบชมพู', 'ทิวลิปขาว', 'ไฮเดรนเยีย', 'เดซี่', 'ทิวลิป']) {
    await page.getByRole('button', { name: new RegExp(`^เพิ่ม${name} ฿`) }).click();
  }
  await page.waitForTimeout(2000);
  if (mobile) {
    await shot('8-builder');
    await soft('scroll the row to the end', async () => {
      await page
        .getByRole('group', { name: 'ดอกไม้' })
        .evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }));
      await page.waitForTimeout(600);
      await shot('8-builder-end');
      await page
        .getByRole('group', { name: 'ดอกไม้' })
        .evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));
    });
  }

  // ---- 6. preset cards ----
  await page.getByRole('button', { name: 'Preset', exact: true }).first().click();
  await expect(page.getByRole('article', { name: 'ช่อวันเกิดแม่' })).toBeVisible();
  await page.waitForTimeout(600);
  await shot('6-builder-presets');
  await page.goto('/th/account/presets');
  await expect(page.getByRole('article', { name: 'ช่อวันเกิดแม่' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('6-account-presets');
  if (!mobile) await shot('4-presets-page');

  // ---- 4. addresses vs profile container ----
  await page.goto('/th/account/addresses');
  await expect(page.getByRole('article', { name: 'บ้านแม่' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('4-addresses');

  // ---- 5. profile (password in a sheet on phones) ----
  await page.goto('/th/account/profile');
  await expect(page.getByRole('heading', { name: 'ข้อมูลส่วนตัว' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot(mobile ? '5-profile' : '4-profile');
  if (mobile) {
    await shot('5-profile-full', true);
    await soft('password sheet', async () => {
      await page.getByRole('button', { name: 'เปลี่ยนรหัสผ่าน' }).click({ timeout: 2000 });
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 2000 });
      await page.waitForTimeout(500);
      await shot('5-password-sheet');
      await page.keyboard.press('Escape');
    });
  }

  // ---- 1 / 9. checkout ----
  await page.goto('/th/builder');
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await page.getByLabel('ข้อความบนการ์ด').fill('สุขสันต์วันเกิดนะคะแม่ รักแม่ที่สุด');
  await page.waitForTimeout(800);
  await shot('1-checkout');
  const pay = page.getByRole('button', { name: /^ชำระเงิน ฿/ }).last();
  await pay.click();
  await page.waitForTimeout(500);
  await shot('9-checkout-missing');
  if (mobile) {
    await soft('missing summary → field', async () => {
      await page.getByRole('button', { name: /^ยังขาด/ }).click({ timeout: 2000 });
      await page.waitForTimeout(700);
      await shot('9-checkout-missing-focus');
    });
  }
  await pickSlot(page, '12:00–15:00', mobile);
  await page.waitForTimeout(400);

  // ---- 2 / 3. payment, success, detail ----
  await pay.click();
  await expect(page.getByRole('img', { name: /QR ทดสอบ/ })).toBeVisible();
  await page.waitForTimeout(600);
  await shot('2-payment');
  await shot('2-payment-full', true);
  await page.getByRole('button', { name: 'จำลองจ่ายสำเร็จ' }).click();
  await expect(page.getByRole('heading', { name: 'สั่งซื้อสำเร็จ' })).toBeVisible();
  await page.waitForTimeout(500);
  await shot('3-success');
  const paidUrl = page.url();

  // Expired (failed payment): one stem.
  await page.goto('/th/builder');
  await page.getByRole('button', { name: /^เพิ่มทิวลิป ฿/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await pickSlot(page, '09:00–12:00', mobile);
  await page
    .getByRole('button', { name: /^ชำระเงิน ฿/ })
    .last()
    .click();
  await page.getByRole('button', { name: 'จำลองจ่ายล้มเหลว' }).click();
  await expect(page.getByRole('heading', { name: 'ชำระเงินไม่สำเร็จ' })).toBeVisible();
  await page.waitForTimeout(500);
  await shot('3-expired');
  await shot('3-expired-full', true);

  await page.goto(paidUrl);
  await expect(page.getByRole('heading', { name: /BB-/ }).first()).toBeVisible();
  await page.waitForTimeout(500);
  await shot('3-order-detail');
  await shot('3-order-detail-full', true);

  // ---- 7. "continue from this bouquet": the hero bouquet opens in the builder ----
  await soft('continue from the hero bouquet', async () => {
    await page.goto('/th');
    await expect(page.locator('[data-hero-scene="ready"]')).toBeVisible({ timeout: 15_000 });
    // Drag to turn it (no zoom, no pan).
    const stage = page.locator('[data-hero-scene]');
    const box = (await stage.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    await shot('7-home-dragged');
    await page.getByRole('link', { name: 'จัดต่อจากช่อนี้' }).click({ timeout: 3000 });
    await expect(page).toHaveURL(/\/th\/builder$/);
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'เปิด', exact: true });
    if (await confirm.isVisible({ timeout: 3000 }).catch(() => false)) await confirm.click();
    await page.waitForTimeout(2500);
    await shot('7-continue-in-builder');
  });
});
