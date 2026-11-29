import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import type { CatalogResponse } from '@bloom-builder/shared';
import { DEV_API_URL, E2E_API_URL } from './e2e-env';
import { expect, test } from './fixtures';

// The README screenshots (docs/readme/*.png), English, every bouquet in kraft paper with a red
// ribbon:
//   SCREENS=1 pnpm --filter web e2e screens-readme --project=desktop
// home.png            the home page at 1440×900, the "tulips-and-roses" hero as the live 3D scene
// builder-desktop.png the builder at 1440×900, a guest's six stems
// builder-mobile.png  the same bouquet at 390×844 (2×)
// The hero bouquets' own paper and ribbon stay as they are on the site (lib/hero/bouquets.ts): this
// spec swaps them in the page's JavaScript as it loads, for these pictures only. The builder shows
// the seed catalog only: the test database also keeps the flowers admin.spec creates.
const repo = join(__dirname, '..', '..', '..');
const out = join(repo, 'docs', 'readme');
const HERO = 'tulips-and-roses';
/**
 * The builder's six stems, added in this order: new stems take FILL_ORDER's slots (3 middle, 0
 * top-left, 1 top-right, 5 front, 2 middle-left, 4 middle-right), so the hydrangea stands in front.
 */
const STEMS = ['Daisy', 'Tulip', 'Pink rose', 'Hydrangea', 'Peony', 'White tulip'];
/** Seed flowers (apps/api/src/seed/seed-data.ts), in catalog order. */
const SEED_SLUGS = new Set([
  'rose-pink',
  'peony',
  'tulip',
  'daisy',
  'lily',
  'hydrangea',
  'rose-red',
  'tulip-white',
  'rose-white',
  'sunflower',
  'carnation',
  'gypsophila',
]);
const PAPER = 'Kraft';
const RIBBON = 'Red';

test.skip(!process.env.SCREENS, 'README screenshots only (SCREENS=1)');
test.describe.configure({ mode: 'serial' });

/**
 * Pins the hero bouquet's wrap: `papers.<x>` and `ribbons.<y>` inside the HERO entry of
 * lib/hero/bouquets.ts become kraft and red in whichever script chunk carries it (dev or
 * production build: both keep the property names). Returns a check that it was swapped.
 */
async function pinHeroWrap(context: BrowserContext) {
  let pinned = false;
  const entry = new RegExp(
    `(['"]${HERO}['"][\\s\\S]{0,4000}?paperHex[\\s\\S]{0,300}?papers\\.)\\w+([\\s\\S]{0,300}?ribbonHex[\\s\\S]{0,300}?ribbons\\.)\\w+`,
  );
  await context.route(/\/_next\/static\/.*\.js(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (!body.includes(HERO) || !entry.test(body)) return route.fulfill({ response, body });
    pinned = true;
    await route.fulfill({ response, body: body.replace(entry, '$1kraft$2red') });
  });
  return () => pinned;
}

/**
 * A context of its own, with the api calls sent to the e2e api like the fixture's, and GET /catalog
 * cut down to the seed flowers.
 */
async function newContext(browser: Browser, options: BrowserContextOptions) {
  const context = await browser.newContext(options);
  await context.route(`${DEV_API_URL}/**`, async (route) => {
    const url = E2E_API_URL + route.request().url().slice(DEV_API_URL.length);
    if (route.request().method() !== 'GET' || !/\/catalog(\?|$)/.test(url)) {
      return route.continue({ url });
    }
    const response = await route.fetch({ url });
    const catalog = (await response.json()) as CatalogResponse;
    const flowers = catalog.flowers.filter((f) => SEED_SLUGS.has(f.slug));
    await route.fulfill({ response, json: { ...catalog, flowers } });
  });
  return context;
}

async function hideDevOverlay(page: Page) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.evaluate(() => document.fonts.ready);
}

test('README: home', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  test.setTimeout(180_000);
  mkdirSync(out, { recursive: true });
  const context = await newContext(browser, {
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce', // the scene stays at its front view, the arrow drawn
  });
  await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
  const wasPinned = await pinHeroWrap(context);
  const page = await context.newPage();
  await page.goto('/en', { waitUntil: 'networkidle' });
  await hideDevOverlay(page);
  await expect(page.locator('[data-hero-arrow]')).toBeVisible();
  // The scene loads after the first interaction (M4.3).
  await page.mouse.move(5, 5);
  await page.mouse.move(15, 15);
  await expect(page.locator('[data-hero-scene="ready"]')).toBeVisible({ timeout: 90_000 });
  expect(wasPinned(), 'the hero bouquet was found in the page scripts and pinned').toBe(true);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, 'home.png') });
  await context.close();
});

async function arrange(page: Page, mobile: boolean) {
  await page.goto('/en/builder', { waitUntil: 'networkidle' });
  await hideDevOverlay(page);
  for (const name of STEMS) {
    await page.getByRole('button', { name: new RegExp(`^Add ${name}, ฿`) }).click();
    await page.waitForTimeout(500);
  }
  // Desktop: the category rail; phones: the tabs above the scene.
  const category = (label: string) =>
    (mobile ? page : page.getByRole('navigation', { name: 'Categories' }))
      .getByRole('button', { name: label, exact: true })
      .first();
  await category('Paper').click();
  await page.getByRole('radio', { name: new RegExp(`^${PAPER} ฿`) }).click();
  await category('Ribbon').click();
  await page.getByRole('radio', { name: new RegExp(`^${RIBBON} ฿`) }).click();
  await category('Flowers').click();
  await expect(page.getByRole('radio', { name: new RegExp(`^${PAPER} `) })).toHaveCount(0);
  // A reload restores the bouquet without its undo steps: the picture of a bouquet opened later.
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: 'networkidle' });
  await hideDevOverlay(page);
  await expect(page.getByTestId('stem-count-badge')).toHaveText(String(STEMS.length));
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  // The phone carousel scrolled along with the cards: back to the first one.
  await page.getByRole('button', { name: new RegExp(`^Add ${STEMS[0]}, ฿`) }).evaluate((card) => {
    for (let el = card.parentElement; el; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1) el.scrollTo({ left: 0, behavior: 'instant' });
    }
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(2500); // the stems have flown in, the wrap has settled
}

test('README: builder', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  test.setTimeout(240_000);
  mkdirSync(out, { recursive: true });
  for (const size of [
    { file: 'builder-desktop.png', width: 1440, height: 900, mobile: false },
    { file: 'builder-mobile.png', width: 390, height: 844, mobile: true },
  ]) {
    const context = await newContext(browser, {
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.mobile ? 2 : 1,
      isMobile: size.mobile,
      hasTouch: size.mobile,
    });
    const page = await context.newPage();
    await arrange(page, size.mobile);
    await page.screenshot({ path: join(out, size.file) });
    await context.close();
  }
});
