import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type AuthResponse, BRAND_NAME } from '@bloom-builder/shared';
import { type EmailKind, lastEmail } from './accounts';
import { seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';

// Logo review pack (#1) → docs/review/<branch>/screens/<area>/<name>.png (gitignored):
//   SCREENS=1 pnpm --filter web e2e screens-logo --workers=1          everything
//   SCREENS=1 pnpm --filter web e2e screens-logo -g header            one area (header, admin, print, og, emails)
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'screens');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

function shooter(page: Page, area: string) {
  const dir = join(root, area);
  mkdirSync(dir, { recursive: true });
  return async (name: string, fullPage = false) => {
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(dir, `${name}.png`), fullPage });
  };
}

async function signInAdmin(page: Page) {
  const admin = seedAdmin();
  await page.goto('/th/login?next=/admin');
  await page.getByLabel('อีเมล').fill(admin.email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL((url) => url.pathname === '/th/admin');
}

test('header', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'every size from the desktop project');
  const shot = shooter(page, 'header');
  const sizes: [string, number, number][] = [
    ['desktop', 1440, 900],
    ['375', 375, 812],
  ];
  for (const [size, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const locale of ['th', 'en'] as const) {
      for (const path of ['', '/orders']) {
        await page.goto(`/${locale}${path}`);
        const home = page.getByRole('link', { name: BRAND_NAME }).first();
        await expect(home).toBeVisible();
        await expect(home.locator('img[src="/brand/logo-mark.svg"]')).toBeVisible();
        // Nothing in the header runs off a 375px screen.
        const overflow = await page
          .locator('header')
          .first()
          .evaluate((h) => h.scrollWidth - h.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        // …and the shop name is shown whole, never cut to "many…".
        const name = home.locator('span');
        expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
        await page
          .locator('header')
          .first()
          .screenshot({
            path: join(root, 'header', `${size}-${locale}${path.replace('/', '-') || '-home'}.png`),
          });
      }
    }
    await page.goto('/th/builder');
    await expect(page.getByTestId('sound-toggle')).toBeVisible();
    await page.waitForTimeout(1500);
    await shot(`${size}-th-builder`);
  }
});

test('admin', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'every size from the desktop project');
  const shot = shooter(page, 'admin');
  await signInAdmin(page);
  const sizes: [string, number, number][] = [
    ['desktop-1440x900', 1440, 900],
    ['rail-820x1180', 820, 1180],
    ['phone-375x812', 375, 812],
  ];
  for (const [size, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'แดชบอร์ด' })).toBeVisible();
    await page.waitForTimeout(800);
    await shot(size);
  }
});

test('print', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'once is enough');
  const shot = shooter(page, 'print');
  const auth = (await (
    await request.post(`${api}/auth/login`, { data: seedAdmin() })
  ).json()) as AuthResponse;
  const orders = (await (
    await request.get(`${api}/admin/orders`, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    })
  ).json()) as { items: { id: string; status: string }[] };
  const order = orders.items.find((o) => o.status === 'paid') ?? orders.items[0]!;
  await signInAdmin(page);
  await page.goto(`/th/admin/orders/${order.id}/print`);
  await expect(page.locator('img[src="/brand/logo-mark-mono.svg"]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shot('screen', true);
  await page.emulateMedia({ media: 'print' });
  await shot('print-media', true);
  await page.pdf({ path: join(root, 'print', 'arrangement-sheet.pdf'), format: 'A4' });
});

test('og', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'once is enough');
  const shot = shooter(page, 'og');
  await page.goto('/th');
  const og = await page.locator('meta[property="og:image"]').getAttribute('content');
  const tw = await page.locator('meta[name="twitter:image"]').getAttribute('content');
  expect(og).toBeTruthy();
  expect(tw).toBeTruthy();
  for (const url of [og!, tw!]) expect((await request.get(url)).status()).toBe(200);
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.goto(og!);
  await shot('opengraph-1200x630');
  // The icons the browser is offered.
  await page.goto('/th');
  const icons = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((links) => links.map((l) => (l as HTMLLinkElement).href));
  expect(icons.some((h) => h.includes('/icon.svg'))).toBe(true);
  expect(icons.some((h) => h.includes('/favicon.ico'))).toBe(true);
  expect(icons.some((h) => h.includes('/apple-icon.png'))).toBe(true);
});

test('emails', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'once is enough');
  test.setTimeout(240_000);
  mkdirSync(join(root, 'emails'), { recursive: true });
  const adminAuth = (await (
    await request.post(`${api}/auth/login`, { data: seedAdmin() })
  ).json()) as AuthResponse;
  const stamp = Date.now();

  for (const locale of ['th', 'en'] as const) {
    const email = `logo-mail-${locale}-${stamp}@example.com`;
    await request.post(`${api}/auth/register`, {
      data: { email, password: 'logo-password', name: locale === 'th' ? 'มาลี' : 'Malee', locale },
    });
    await request.post(`${api}/auth/forgot-password`, { data: { email } });
    const inviteEmail = `logo-mail-invite-${locale}-${stamp}@example.com`;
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
      await page.setViewportSize({ width: 390, height: 844 });
      await page.setContent(
        `<p style="font:13px sans-serif;margin:8px">Subject: ${mail.subject}</p>${mail.html}`,
        { waitUntil: 'load' },
      );
      const logo = page.locator(`img[alt="${BRAND_NAME}"]`);
      await expect(logo).toBeVisible();
      expect(await logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(
        0,
      );
      await page.screenshot({
        path: join(root, 'emails', `${locale}-${kind}.png`),
        fullPage: true,
      });
      if (kind === 'verify_email') {
        // Images blocked (as many mail apps do by default): the alt text keeps the shop name.
        const blocked = mail.html.replace(
          /src="[^"]*logo-email\.png"/,
          'src="http://127.0.0.1:9/x.png"',
        );
        await page.setContent(blocked, { waitUntil: 'load' });
        await page.screenshot({ path: join(root, 'emails', `${locale}-${kind}-no-images.png`) });
      }
    }
  }
});
