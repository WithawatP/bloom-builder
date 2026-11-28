import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Locator } from '@playwright/test';
import { signUp } from './accounts';
import { seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';

// M5.4 polish review pack → docs/review/<branch>/m54-polish/<area>/<name>.png (gitignored):
//   SCREENS=1 pnpm --filter web e2e screens-polish              everything
//   SCREENS=1 pnpm --filter web e2e screens-polish -g dropdown  one area (dropdown, buttons, modal, tabs)
// Mid-animation frames are exact: every running animation/transition is paused and set to the
// same moment (Web Animations API), then shot.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'm54-polish');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

function shooter(page: Page, area: string, prefix: string) {
  const dir = join(root, area);
  mkdirSync(dir, { recursive: true });
  return async (name: string, target?: Locator, pad = 24) => {
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    const path = join(dir, `${prefix}${name}.png`);
    if (!target) return void (await page.screenshot({ path }));
    const box = (await target.boundingBox())!;
    const vp = page.viewportSize()!;
    const x = Math.max(0, box.x - pad);
    const y = Math.max(0, box.y - pad);
    await page.screenshot({
      path,
      clip: {
        x,
        y,
        width: Math.min(vp.width - x, box.width + pad * 2),
        height: Math.min(vp.height - y, box.height + pad * 2),
      },
    });
  };
}

/** Pauses every animation and transition on the page at `ms` after it started. */
async function freezeAt(page: Page, ms: number) {
  await page.evaluate((t) => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = t;
    }
  }, ms);
}
async function resume(page: Page) {
  await page.evaluate(() => {
    for (const a of document.getAnimations()) a.play();
  });
}

async function signIn(page: Page, email: string, password: string, next: string, locale = 'th') {
  await page.goto(`/${locale}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel(locale === 'th' ? 'อีเมล' : 'Email').fill(email);
  await page.getByLabel(locale === 'th' ? 'รหัสผ่าน' : 'Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: locale === 'th' ? 'เข้าสู่ระบบ' : 'Sign in' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  await page.waitForLoadState('networkidle');
  await page.goto(`/${locale}${next}`);
}

/** Opens `combobox`, shoots the opening at 0 / 60 / 140 ms and open, then the closing at 80 ms. */
async function shootDropdown(
  page: Page,
  shot: ReturnType<typeof shooter>,
  combobox: Locator,
  name: string,
) {
  await shot(`${name}-0-closed`);
  await combobox.click();
  for (const ms of [60, 140]) {
    await freezeAt(page, ms);
    await shot(`${name}-1-opening-${ms}ms`);
  }
  await resume(page);
  await page.waitForTimeout(500);
  await shot(`${name}-2-open`);
  // The highlight under the pointer, then on the row below (it slides).
  const rows = page.locator('[role="listbox"][data-state="open"] [role="option"]');
  const count = await rows.count();
  await rows.nth(0).hover();
  await page.waitForTimeout(450);
  await shot(`${name}-3-hover`);
  await rows.nth(Math.min(2, count - 1)).hover();
  await freezeAt(page, 120);
  await shot(`${name}-4-highlight-sliding`);
  await resume(page);
  await page.keyboard.press('Escape');
  await freezeAt(page, 80);
  await shot(`${name}-5-closing-80ms`);
  await resume(page);
  await page.waitForTimeout(300);
}

test('dropdown', async ({ page, request, api }, info) => {
  test.setTimeout(240_000);
  const prefix = `${info.project.name}-`;
  const shot = shooter(page, 'dropdown', prefix);
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 375, height: 740 });

  // Customer: the address form (in a modal / bottom sheet).
  const email = `polish-${info.project.name}-${Date.now()}@example.com`;
  const password = 'polish-e2e-password';
  await signUp(request, api, { email, password, name: 'มาลี ใจดี', locale: 'th' });
  await signIn(page, email, password, '/account/addresses');
  await page.getByRole('button', { name: 'เพิ่มที่อยู่' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'เพิ่มที่อยู่จัดส่ง' });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(500);
  const province = dialog.getByRole('combobox', { name: 'จังหวัด' });
  await province.scrollIntoViewIfNeeded();
  await shootDropdown(page, shot, province, 'customer-province');
  await province.click();
  await page.getByRole('option', { name: 'กรุงเทพฯ' }).click();
  await page.waitForTimeout(400);
  const district = dialog.getByRole('combobox', { name: 'เขต' });
  await shootDropdown(page, shot, district, 'customer-district-long');

  // Admin: the order filters.
  const admin = seedAdmin();
  await page.context().clearCookies();
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, admin.email, admin.password, '/admin/orders');
  const status = page.getByRole('combobox', { name: 'สถานะ' });
  await expect(status).toBeVisible();
  await page.waitForTimeout(800);
  await shootDropdown(page, shot, status, 'admin-status');

  // Menus: the account menu (desktop) and a row's "…" menu (admin presets).
  if (info.project.name === 'desktop') {
    const account = page.getByRole('button', { name: 'บัญชี' });
    if (await account.isVisible()) {
      await account.click();
      await freezeAt(page, 100);
      await shot('menu-account-opening-100ms');
      await resume(page);
      await page.waitForTimeout(450);
      await shot('menu-account-open');
      await page.keyboard.press('Escape');
    }
  }
});

test('buttons', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'hover needs a mouse; press is the same on phones');
  test.setTimeout(120_000);
  const shot = shooter(page, 'buttons', '');
  await page.goto('/th/login');
  await page.waitForTimeout(800);
  const cases: [string, Locator][] = [
    ['primary', page.getByRole('button', { name: 'เข้าสู่ระบบ' })],
    ['secondary', page.locator('header').getByRole('link', { name: 'เข้าสู่ระบบ' })],
    ['icon-cloud', page.getByTestId('sound-toggle')],
  ];
  for (const [name, button] of cases) {
    if (!(await button.isVisible())) continue;
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await shot(`${name}-1-rest`, button);
    await button.hover();
    await page.waitForTimeout(450);
    await shot(`${name}-2-hover`, button);
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await shot(`${name}-3-pressed`, button);
    // Released: the spring back, mid-way (overshoot) and settled.
    await page.evaluate(() => document.addEventListener('click', (e) => e.preventDefault(), true));
    await page.mouse.up();
    await freezeAt(page, 140);
    await shot(`${name}-4-released-140ms`, button);
    await resume(page);
    await page.waitForTimeout(450);
    await shot(`${name}-5-settled`, button);
  }
  // A disabled button does not move.
  await page.goto('/th/forgot-password');
});

test('modal', async ({ page }, info) => {
  test.setTimeout(120_000);
  const shot = shooter(page, 'modal', `${info.project.name}-`);
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/th');
  await page.waitForTimeout(800);
  const open =
    info.project.name === 'mobile'
      ? page.getByRole('button', { name: 'เปิดเมนู' })
      : page.getByRole('button', { name: 'ภาษา' }).first();
  if (info.project.name !== 'mobile') {
    // Desktop: the login page's "forgot password" has no modal; use the builder's guest gate.
    await page.goto('/th/builder');
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Preset' }).first().click();
  } else {
    await open.click();
  }
  for (const ms of [60, 150]) {
    await freezeAt(page, ms);
    await shot(`1-opening-${ms}ms`);
  }
  await resume(page);
  await page.waitForTimeout(500);
  await shot('2-open');
  await page.keyboard.press('Escape');
  await freezeAt(page, 80);
  await shot('3-closing-80ms');
  await resume(page);
});

test('tabs', async ({ page, request, api }, info) => {
  test.setTimeout(120_000);
  const shot = shooter(page, 'tabs', `${info.project.name}-`);
  const email = `polish-tabs-${info.project.name}-${Date.now()}@example.com`;
  const password = 'polish-e2e-password';
  await signUp(request, api, { email, password, name: 'มาลี', locale: 'th' });
  await signIn(page, email, password, '/account/profile');
  await page.waitForTimeout(800);
  const nav = page.getByRole('navigation', { name: 'เมนูบัญชี' });
  await shot('1-account-profile', nav, 8);
  await nav.getByRole('link', { name: 'ที่อยู่จัดส่ง' }).click();
  await page.waitForURL(/addresses/);
  await freezeAt(page, 40);
  await shot('2-account-sliding-40ms', nav, 8);
  await resume(page);
  await page.waitForTimeout(500);
  await shot('3-account-addresses', nav, 8);

  // Builder categories.
  await page.goto('/th/builder');
  await page.waitForTimeout(1500);
  const rail = page.getByRole('navigation', { name: 'หมวด' });
  await rail.getByRole('button', { name: 'กระดาษ' }).click();
  await freezeAt(page, 40);
  await shot('4-builder-rail-sliding-40ms', rail, 8);
  await resume(page);
  await page.waitForTimeout(500);
  await shot('5-builder-rail-papers', rail, 8);
});
