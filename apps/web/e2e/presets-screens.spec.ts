import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AuthResponse, CatalogResponse } from '@bloom-builder/shared';
import { expect, test } from '@playwright/test';

// Review screenshots of the presets UI (SCREENS=1 pnpm --filter web e2e presets-screens), saved to
// docs/review/<branch>/presets/<project>-*.png (gitignored). Thai, desktop and mobile.
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const out = join(repo, 'docs', 'review', branch, 'presets');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

test('presets review screens', async ({ page, request }, info) => {
  mkdirSync(out, { recursive: true });
  const shot = (name: string) =>
    page.screenshot({ path: join(out, `${info.project.name}-${name}.png`) });
  const email = `presets-screens-${info.project.name}-${Date.now()}@example.com`;
  const password = 'presets-screens-password';
  const auth = (await (
    await request.post(`${API}/auth/register`, {
      data: { email, password, name: 'ลูกค้ารีวิว', locale: 'th' },
    })
  ).json()) as AuthResponse;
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
  await page.screenshot({
    path: join(out, `${info.project.name}-7-account-presets.png`),
    fullPage: true,
  });
});
