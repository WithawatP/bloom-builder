import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogResponse } from '@bloom-builder/shared';
import type { BrowserContext } from '@playwright/test';
import { DEV_API_URL, E2E_API_URL, demoCustomer, seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';

// M5.3 before/after pack: the same pages at 375px and 1440px before and after the clean-up,
// to prove nothing visible changed. The api answers are recorded on the first run and replayed
// on the next ones (and the clock is pinned), so data and dates cannot make a difference:
//   SCREENS=1 TAG=before pnpm --filter web e2e screens-m53 --project=desktop   records + shoots
//   SCREENS=1 TAG=after  pnpm --filter web e2e screens-m53 --project=desktop   replays + shoots
//   node scripts/compare-shots.mjs docs/review/<branch>/m53/before docs/review/<branch>/m53/after
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'm53');
const tag = process.env.TAG ?? 'before';

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

interface Recorded {
  status: number;
  contentType: string;
  body: string;
}
interface Fixture {
  now: number;
  /** The home hero bouquet of that visit (the server picks one at random every few minutes). */
  hero?: string;
  bouquet: { flowerId: string; slot: number }[];
  paperId: string;
  ribbonId: string;
  responses: Record<string, Recorded>;
}

const API_PREFIXES = [DEV_API_URL, E2E_API_URL];
const apiKey = (method: string, url: string): string | null => {
  const prefix = API_PREFIXES.find((p) => url.startsWith(p));
  return prefix ? `${method} ${url.slice(prefix.length)}` : null;
};

async function tapeFor(
  context: BrowserContext,
  name: string,
  make: () => Promise<Omit<Fixture, 'responses'>>,
): Promise<{ fixture: Fixture; save: () => void }> {
  const file = join(root, 'api', `${name}.json`);
  if (existsSync(file)) {
    const fixture = JSON.parse(readFileSync(file, 'utf8')) as Fixture;
    const missing = new Set<string>();
    await context.route(`${DEV_API_URL}/**`, async (route) => {
      const key = apiKey(route.request().method(), route.request().url())!;
      const hit = fixture.responses[key];
      if (!hit) {
        missing.add(key);
        return route.fallback();
      }
      await route.fulfill({ status: hit.status, contentType: hit.contentType, body: hit.body });
    });
    return {
      fixture,
      save: () => {
        if (missing.size)
          writeFileSync(join(root, tag, `${name}-missing.txt`), [...missing].join('\n'));
      },
    };
  }
  const fixture: Fixture = { ...(await make()), responses: {} };
  context.on('response', async (res) => {
    const key = apiKey(res.request().method(), res.url());
    if (!key) return;
    const body = await res.text().catch(() => null);
    if (body === null) return;
    fixture.responses[key] = {
      status: res.status(),
      contentType: res.headers()['content-type'] ?? 'application/json',
      body,
    };
  });
  return {
    fixture,
    save: () => {
      mkdirSync(join(root, 'api'), { recursive: true });
      writeFileSync(file, JSON.stringify(fixture));
    },
  };
}

async function settle(page: Page, ms = 900) {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

/** Same pseudo-random sequence every run (the home hero picks a bouquet at random). */
async function pinRandom(page: Page) {
  await page.addInitScript(() => {
    let seed = 42;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  });
}

function shooter(page: Page, width: number) {
  const dir = join(root, tag);
  mkdirSync(dir, { recursive: true });
  return async (name: string, fullPage = true) => {
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.screenshot({
      path: join(dir, `${width}-${name}.png`),
      fullPage,
      animations: 'disabled',
      caret: 'hide',
    });
  };
}

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/th/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
}

const VIEWPORTS = [
  { width: 375, height: 812, isMobile: true, hasTouch: true },
  { width: 1440, height: 900, isMobile: false, hasTouch: false },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(`${vp.width}px`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      locale: 'th-TH',
      timezoneId: 'Asia/Bangkok',
    });

    test('customer', async ({ page, context, request, api }) => {
      test.skip(test.info().project.name !== 'desktop', 'own viewports');
      test.setTimeout(300_000);
      const { fixture, save } = await tapeFor(context, `customer-${vp.width}`, async () => {
        const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
        const stocked = catalog.flowers.filter((f) => f.sellableStock >= 2);
        return {
          now: Date.now(),
          bouquet: [0, 1, 2].map((slot) => ({
            flowerId: stocked[slot % stocked.length]!.id,
            slot,
          })),
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
        };
      });
      await page.clock.setFixedTime(fixture.now);
      await pinRandom(page);
      if (fixture.hero) {
        await page.addInitScript(
          (hero) => sessionStorage.setItem('bb_hero_bouquet', hero),
          fixture.hero,
        );
      }
      const shot = shooter(page, vp.width);

      await page.goto('/th');
      await settle(page, 1500);
      fixture.hero ??=
        (await page.evaluate(() => sessionStorage.getItem('bb_hero_bouquet'))) ?? undefined;
      await shot('home');

      const customer = demoCustomer();
      await signIn(page, customer.email, customer.password, '/builder');
      await settle(page, 2500);
      await shot('builder-empty', false);

      await page.evaluate(
        ({ bouquet, paperId, ribbonId }) =>
          sessionStorage.setItem(
            'bb_bouquet',
            JSON.stringify({
              state: {
                stems: bouquet.map((s, i) => ({ id: `s${i}`, ...s })),
                paperId,
                ribbonId,
              },
              version: 0,
            }),
          ),
        fixture,
      );
      await page.reload();
      await settle(page, 3000);
      await shot('builder-bouquet', false);

      await page.goto('/th/checkout');
      await expect(page.getByRole('heading').first()).toBeVisible();
      await settle(page, 1200);
      await shot('checkout');

      for (const tab of ['orders', 'profile', 'addresses', 'presets'] as const) {
        await page.goto(`/th/account/${tab}`);
        await settle(page, 1200);
        await shot(`account-${tab}`);
      }
      await page.goto('/th/account/orders');
      await page.getByRole('link', { name: /BB-/ }).first().click();
      await expect(page.getByRole('heading', { name: /BB-/ })).toBeVisible();
      await settle(page, 1200);
      await shot('order-detail');
      save();
    });

    test('admin', async ({ page, context }) => {
      test.skip(test.info().project.name !== 'desktop', 'own viewports');
      test.setTimeout(300_000);
      const { fixture, save } = await tapeFor(context, `admin-${vp.width}`, async () => ({
        now: Date.now(),
        bouquet: [],
        paperId: '',
        ribbonId: '',
      }));
      await page.clock.setFixedTime(fixture.now);
      await pinRandom(page);
      const shot = shooter(page, vp.width);
      const admin = seedAdmin();
      await signIn(page, admin.email, admin.password, '/admin');
      for (const [name, path] of [
        ['admin-dashboard', '/th/admin'],
        ['admin-orders', '/th/admin/orders'],
        ['admin-customers', '/th/admin/customers'],
        ['admin-team', '/th/admin/team'],
        ['admin-flowers', '/th/admin/flowers'],
        ['admin-options', '/th/admin/options'],
        ['admin-presets', '/th/admin/presets'],
        ['admin-delivery', '/th/admin/delivery'],
      ] as const) {
        await page.goto(path);
        await settle(page, 1500);
        await shot(name);
      }
      save();
    });
  });
}
