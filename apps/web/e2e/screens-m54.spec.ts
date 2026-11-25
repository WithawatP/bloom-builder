import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type AuthResponse, BRAND_NAME, type CatalogResponse } from '@bloom-builder/shared';
import { type EmailKind, lastEmail } from './accounts';
import { seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';

// M5.4 review pack → docs/review/<branch>/m54/<area>/<name>.png (gitignored):
//   SCREENS=1 pnpm --filter web e2e screens-m54              everything
//   SCREENS=1 pnpm --filter web e2e screens-m54 -g ring      one area (header, ring, dashboard, emails)
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'm54');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

function shooter(page: Page, area: string, prefix = '') {
  const dir = join(root, area);
  mkdirSync(dir, { recursive: true });
  return async (name: string, fullPage = false) => {
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(dir, `${prefix}${name}.png`), fullPage });
  };
}

test('header', async ({ page }, info) => {
  const shot = shooter(page, 'header', `${info.project.name}-`);
  for (const locale of ['th', 'en'] as const) {
    await page.goto(`/${locale}`);
    await expect(page.getByRole('link', { name: BRAND_NAME }).first()).toBeVisible();
    await expect(page).toHaveTitle(new RegExp(BRAND_NAME));
    await shot(`${locale}-home`);
    await page.goto(`/${locale}/login`);
    await expect(page).toHaveTitle(new RegExp(BRAND_NAME));
    await shot(`${locale}-login`);
    await page.goto(`/${locale}/builder`);
    await expect(page.getByTestId('sound-toggle')).toBeVisible();
    await page.waitForTimeout(1500);
    await shot(`${locale}-builder`);
    if (info.project.name === 'mobile') {
      // The narrowest phone: the builder title must not be cut.
      await page.setViewportSize({ width: 375, height: 812 });
      await page.waitForTimeout(800);
      const title = page.getByRole('heading', { level: 1 });
      expect(await title.evaluate((h) => h.scrollWidth - h.clientWidth)).toBeLessThanOrEqual(1);
      await shot(`${locale}-builder-375`);
      await page.setViewportSize({ width: 412, height: 915 });
    }
  }
});

/** Holds a flower card over the bouquet (desktop drag, M4.3) and shoots the rings breathing. */
test('ring', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'cards are dragged on desktop only');
  test.setTimeout(180_000);
  const shot = shooter(page, 'ring');
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const flowers = catalog.flowers.filter((f) => f.sellableStock >= 4);
  expect(flowers.length).toBeGreaterThan(1);
  const card = (name: string) => page.getByRole('button', { name: new RegExp(`^Add ${name},`) });

  await page.goto('/en/builder');
  await page.waitForFunction(() => '__bbBouquetTargets' in window, null, { timeout: 60_000 });

  async function holdOverBouquet(prefix: string) {
    const target = await page.evaluate(() => {
      const t = (
        window as {
          __bbBouquetTargets?: () => {
            bouquet: { x: number; y: number };
            slots: { x?: number; y?: number; empty: boolean }[];
          };
        }
      ).__bbBouquetTargets!();
      const empty = t.slots.find((s) => s.empty && s.x !== undefined);
      return empty && empty.x !== undefined ? { x: empty.x, y: empty.y! } : t.bouquet;
    });
    const box = (await card(flowers[1]!.name.en).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2 - 10, { steps: 3 });
    await page.mouse.move(target.x, target.y, { steps: 12 });
    // Two moments of the breath (1.6s cycle): small, then large.
    await page.waitForTimeout(200);
    await shot(`${prefix}-a`);
    await page.waitForTimeout(800);
    await shot(`${prefix}-b`);
    await page.keyboard.press('Escape');
    await page.mouse.up();
  }

  // Empty (small) bouquet: one ring round it.
  await holdOverBouquet('1-empty-bouquet');
  // Four stems: a large bouquet with two empty slots, each with a faint ring.
  for (let i = 0; i < 4; i++) await card(flowers[0]!.name.en).click();
  await page.waitForTimeout(1500);
  await holdOverBouquet('2-large-bouquet');
});

test('dashboard', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'every size from the desktop project');
  test.setTimeout(300_000);
  const shot = shooter(page, 'dashboard');
  const admin = seedAdmin();
  await page.goto('/th/login?next=/admin');
  await page.getByLabel('อีเมล').fill(admin.email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL((url) => url.pathname === '/th/admin');
  expect(request).toBeDefined();
  expect(api).toBeDefined();

  const sizes: [string, number, number][] = [
    ['desktop-1440x900', 1440, 900],
    ['ipad-1180x820', 1180, 820],
    ['ipad-820x1180', 820, 1180],
    ['phone-390x844', 390, 844],
  ];
  for (const [size, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect(page.getByTestId('sales-chart')).toBeVisible();
    if (size === 'desktop-1440x900') {
      // Mid count-up / mid draw.
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(root, 'dashboard', `${size}-0-animating.png`) });
    }
    await page.waitForTimeout(1200);
    await shot(`${size}-1-7days`, true);
    await page.getByTestId('range-30').click();
    await page.waitForTimeout(1000);
    await shot(`${size}-2-30days`, true);
    // A tooltip on the orders chart.
    const bars = page.getByTestId('orders-chart').locator('svg');
    const box = (await bars.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
    await page.waitForTimeout(200);
    await page.getByTestId('orders-chart').screenshot({
      path: join(root, 'dashboard', `${size}-3-orders-tooltip.png`),
    });
  }
});

test('emails', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'once is enough');
  test.setTimeout(240_000);
  mkdirSync(join(root, 'emails'), { recursive: true });
  const admin = seedAdmin();
  const adminAuth = (await (
    await request.post(`${api}/auth/login`, { data: admin })
  ).json()) as AuthResponse;
  const stamp = Date.now();

  for (const locale of ['th', 'en'] as const) {
    const email = `m54-mail-${locale}-${stamp}@example.com`;
    await request.post(`${api}/auth/register`, {
      data: { email, password: 'm54-password', name: locale === 'th' ? 'มาลี' : 'Malee', locale },
    });
    await request.post(`${api}/auth/forgot-password`, { data: { email } });
    const inviteEmail = `m54-mail-invite-${locale}-${stamp}@example.com`;
    await request.post(`${api}/admin/team/invites`, {
      headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      data: { email: inviteEmail, locale },
    });
    const kinds: [EmailKind, string][] = [
      ['verify_email', email],
      ['reset_password', email],
      ['admin_invite', inviteEmail],
    ];
    for (const [kind, to] of kinds) {
      const mail = await lastEmail(request, api, to, kind);
      expect(mail.subject).toContain(BRAND_NAME);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.setContent(
        `<p style="font:13px sans-serif;margin:8px">Subject: ${mail.subject}</p>${mail.html}`,
        { waitUntil: 'load' },
      );
      await page.screenshot({
        path: join(root, 'emails', `${locale}-${kind}.png`),
        fullPage: true,
      });
    }
  }
});

/**
 * Petals mid-fall (M5.4 round 2): "start arranging" pressed on the home page, shot as the burst
 * starts, mid-fall and late — it keeps falling over the builder (the layout's layer). Phones also
 * at 375px.
 */
test('petals', async ({ page }, info) => {
  test.setTimeout(120_000);
  const dir = join(root, 'petals');
  mkdirSync(dir, { recursive: true });
  const widths = info.project.name === 'mobile' ? [412, 375] : [1440];
  // Compile the builder first so the hop is quick.
  await page.goto('/th/builder');
  for (const width of widths) {
    if (width !== page.viewportSize()?.width) {
      await page.setViewportSize({ width, height: page.viewportSize()?.height ?? 900 });
    }
    await page.goto('/th');
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.waitForTimeout(1200);
    await page.getByRole('link', { name: 'เริ่มจัดช่อ' }).first().click();
    for (const [name, wait] of [
      ['1-start', 250],
      ['2-mid', 650],
      ['3-late', 700],
    ] as const) {
      await page.waitForTimeout(wait);
      await page.screenshot({ path: join(dir, `${info.project.name}-${width}-${name}.png`) });
    }
  }
});

/** The development sound lab (/dev/sounds) with its measured levels. */
test('sound-lab', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a desktop page');
  const shot = shooter(page, 'sound-lab');
  await page.goto('/th/dev/sounds');
  await expect(page.locator('[data-loudness]').first()).toBeVisible();
  await shot('desktop', true);
});
