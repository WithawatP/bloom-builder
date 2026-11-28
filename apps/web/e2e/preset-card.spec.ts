import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { signUp } from './accounts';
import { demoCustomer, seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';
import {
  type PresetScenario,
  presetScenarios,
  SCENARIO_NAMES,
  scrollsSideways,
} from './preset-scenarios';

// Issue #9: a preset card never makes the page wider than a phone. The account's presets page with
// a preset of six discontinued flowers (plus the other states) at 375px and 320px: no sideways
// scroll, count badges instead of names, "price unavailable" on one line, every button whole and
// ≥ 44px. Review pack (SCREENS=1) → docs/review/<branch>/preset-card/.

const ALL: PresetScenario[] = ['ready', 'some_discontinued', 'all_discontinued', 'mixed'];

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/th/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  await page.waitForLoadState('networkidle');
  await page.goto(`/th${next}`);
}

async function customerWithPresets(
  request: Parameters<typeof signUp>[0],
  api: string,
  tag: string,
) {
  const email = `preset-card-${tag}-${Date.now()}@example.com`;
  const password = 'preset-card-password';
  const auth = await signUp(request, api, { email, password, name: 'มาลี ใจดี', locale: 'th' });
  const scenario = await presetScenarios(request, api, auth.accessToken, ALL);
  return { email, password, ...scenario };
}

test('presets page: no sideways scroll at 375px and 320px with six discontinued flowers', async ({
  page,
  request,
  api,
}, info) => {
  test.skip(info.project.name !== 'mobile', 'phone widths');
  const { email, password, presets, cleanup } = await customerWithPresets(
    request,
    api,
    info.project.name,
  );
  try {
    expect(presets.all_discontinued!.availability.soldOutFlowers).toHaveLength(6);
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, email, password, '/account/presets');

    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      for (const s of ALL)
        await expect(page.getByRole('article', { name: SCENARIO_NAMES[s] })).toBeVisible();
      expect(await scrollsSideways(page), `sideways scroll at ${width}px`).toBe(0);

      const gone = page.getByRole('article', { name: SCENARIO_NAMES.all_discontinued });
      await expect(gone.getByText('เลิกขายแล้ว 6 ดอก', { exact: true })).toBeVisible();
      // No flower names in the card.
      await expect(gone.getByText(/ดอกทดสอบ/)).toHaveCount(0);
      const mixed = page.getByRole('article', { name: SCENARIO_NAMES.mixed });
      await expect(mixed.getByText('เลิกขายแล้ว 4 ดอก', { exact: true })).toBeVisible();
      await expect(mixed.getByText('หมดชั่วคราว 2 ดอก', { exact: true })).toBeVisible();
      await expect(
        page
          .getByRole('article', { name: SCENARIO_NAMES.some_discontinued })
          .getByText('เลิกขายแล้ว 2 ดอก', { exact: true }),
      ).toBeVisible();

      // "ยังคิดราคาไม่ได้" on one line (28px line height).
      const unknown = gone.getByText('ยังคิดราคาไม่ได้', { exact: true });
      expect((await unknown.boundingBox())!.height).toBeLessThanOrEqual(30);

      // Every button of every card inside the screen and ≥ 44px tall.
      for (const s of ALL) {
        const card = page.getByRole('article', { name: SCENARIO_NAMES[s] });
        const cardBox = (await card.boundingBox())!;
        expect(cardBox.x + cardBox.width, `${s} card right edge`).toBeLessThanOrEqual(width);
        for (const button of await card.getByRole('button').all()) {
          const box = (await button.boundingBox())!;
          expect(box.height, `${s} button height`).toBeGreaterThanOrEqual(44);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width, `${s} button right edge at ${width}px`).toBeLessThanOrEqual(
            cardBox.x + cardBox.width,
          );
        }
      }
    }
  } finally {
    await cleanup();
  }
});

const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();

test('review pack: preset cards at 320/375/1440px', async ({ page, request, api }, info) => {
  test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');
  test.skip(info.project.name !== 'desktop', 'one run sets every width');
  test.setTimeout(300_000);
  const dir = join(repo, 'docs', 'review', branch, 'preset-card');
  mkdirSync(dir, { recursive: true });
  const { email, password, cleanup } = await customerWithPresets(request, api, 'screens');
  const overflow: string[] = [];
  async function check(name: string) {
    const extra = await scrollsSideways(page);
    if (extra > 0) overflow.push(`${name}: ${extra}px`);
  }
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, email, password, '/account/presets');
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    for (const width of [320, 375, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 812 });
      await page.waitForTimeout(300);
      await check(`presets ${width}`);
      await page.screenshot({ path: join(dir, `${width}-page.png`), fullPage: true });
      for (const s of ALL) {
        const card = page.getByRole('article', { name: SCENARIO_NAMES[s] });
        await card.scrollIntoViewIfNeeded();
        await card.screenshot({ path: join(dir, `${width}-${s}.png`) });
      }
    }

    // The same cards in the builder's Presets tab (sideways row on a phone).
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 812 });
      await page.goto('/th/builder');
      await page.getByRole('button', { name: 'Preset', exact: true }).first().click();
      await expect(page.getByRole('article', { name: SCENARIO_NAMES.mixed })).toBeVisible();
      await page.waitForTimeout(600);
      await check(`builder presets ${width}`);
      await page.screenshot({ path: join(dir, `builder-${width}.png`) });
    }

    // The other customer pages on a phone, as a demo customer with orders (order cards).
    await page.context().clearCookies();
    const demo = demoCustomer();
    await page.setViewportSize({ width: 320, height: 812 });
    await signIn(page, demo.email, demo.password, '/account/orders');
    await expect(page.locator('a[href*="/account/orders/"]').first()).toBeVisible();
    await check('orders 320');
    await page.screenshot({ path: join(dir, 'orders-320.png'), fullPage: true });
    const order = await page.locator('a[href*="/account/orders/"]').first().getAttribute('href');
    for (const [name, path] of [
      ['order-detail', order!],
      ['profile', '/th/account/profile'],
      ['addresses', '/th/account/addresses'],
      ['home', '/th'],
      ['builder-flowers', '/th/builder'],
    ] as const) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(600);
      await check(`${name} 320`);
      await page.screenshot({
        path: join(dir, `${name}-320.png`),
        fullPage: name !== 'builder-flowers',
      });
    }

    // Back office on a phone: presets list (filtered to this customer) and the customer's page.
    await page.context().clearCookies();
    const admin = seedAdmin();
    await signIn(page, admin.email, admin.password, '/admin/presets');
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 812 });
      await page.goto('/th/admin/presets');
      await expect(page.getByText(SCENARIO_NAMES.mixed).first()).toBeVisible();
      await check(`admin presets ${width}`);
      await page.screenshot({ path: join(dir, `admin-presets-${width}.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('link', { name: 'มาลี ใจดี' }).first().click();
    await expect(page.getByText(SCENARIO_NAMES.mixed).first()).toBeVisible();
    await check('admin customer 375');
    await page.screenshot({ path: join(dir, 'admin-customer-375.png'), fullPage: true });
  } finally {
    await cleanup();
  }
  console.log(overflow.length ? `sideways scroll: ${overflow.join(', ')}` : 'no sideways scroll');
  expect(overflow).toEqual([]);
});
