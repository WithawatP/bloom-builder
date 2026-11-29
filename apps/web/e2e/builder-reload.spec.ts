import type { CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext, Page } from '@playwright/test';
import { signUp } from './accounts';
import { DEV_API_URL } from './e2e-env';
import { expect, test } from './fixtures';
import th from '../messages/th.json';

// A phone that reloads /builder again and again while it is still loading must still end up on
// the 3D scene, never on "Getting the studio ready" (seen with `pnpm dev:lan`: only leaving the
// page and coming back brought the bouquet). Guest or signed in, with and without a bouquet kept
// in sessionStorage.
//
// Signed in, every load restores the session from the refresh cookie while the catalog is still
// on its way. Which one answers first depends on the network; on a phone reloading mid-load the
// refresh often wins. The signed-in cases make it win every time: each catalog request is held
// until the page's own /auth/refresh has answered.

const SCENE = th.Builder.scene.label;
const LOADING = th.Builder.loading;

/** Reload as soon as the previous load committed, at delays that land on every loading stage. */
const DELAYS = [0, 40, 120, 250, 400, 600, 900, 60, 1300, 180, 1700, 30];

async function reloadWhileLoading(page: Page) {
  for (const ms of DELAYS) {
    await page.reload({ waitUntil: 'commit' });
    await page.waitForTimeout(ms);
  }
  await page.reload({ waitUntil: 'commit' });
}

async function keepBouquet(page: Page, request: APIRequestContext, api: string) {
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const bouquet = JSON.stringify({
    state: {
      stems: catalog.flowers
        .slice(0, 3)
        .map((flower, slot) => ({ id: `s${slot}`, flowerId: flower.id, slot })),
      paperId: catalog.papers[0]?.id ?? null,
      ribbonId: catalog.ribbons[0]?.id ?? null,
    },
    version: 0,
  });
  await page.evaluate((value) => sessionStorage.setItem('bb_bouquet', value), bouquet);
}

async function signIn(page: Page, request: APIRequestContext, api: string, tag: string) {
  const email = `builder-reload-${tag}-${Date.now()}@example.com`;
  const password = 'builder-reload-password';
  await signUp(request, api, { email, password, name: 'Reload E2E', locale: 'th' });
  await page.goto('/en/login?next=/builder');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(th|en)\/builder/);
}

/** Holds each catalog request until a refresh answer reaches the page after it was sent. */
async function refreshAnswersFirst(page: Page) {
  let refreshes = 0;
  page.on('requestfinished', (req) => {
    if (req.url().endsWith('/auth/refresh')) refreshes += 1;
  });
  page.on('requestfailed', (req) => {
    if (req.url().endsWith('/auth/refresh')) refreshes += 1;
  });
  await page.route(`${DEV_API_URL}/catalog`, async (route) => {
    const seen = refreshes;
    const until = Date.now() + 5_000;
    while (refreshes === seen && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await route.fallback().catch(() => undefined); // (the page may have reloaded meanwhile)
  });
}

for (const signedIn of [false, true]) {
  for (const withBouquet of [false, true]) {
    const name = `${signedIn ? 'signed in' : 'guest'}, ${withBouquet ? 'bouquet in sessionStorage' : 'nothing kept'}`;
    test(`reloading /builder while it loads still shows the scene (${name})`, async ({
      page,
      request,
      api,
    }, info) => {
      if (signedIn) {
        await signIn(page, request, api, `${info.project.name}-${withBouquet ? 'b' : 'e'}`);
        await refreshAnswersFirst(page);
      }
      await page.goto('/th/builder', { waitUntil: 'commit' });
      if (withBouquet) await keepBouquet(page, request, api);
      await reloadWhileLoading(page);
      await expect(page.getByRole('img', { name: SCENE })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('status', { name: LOADING })).toHaveCount(0);
    });
  }
}

test('a builder still loading after a while says so, and trying again opens it', async ({
  page,
}) => {
  // The catalog never answers until the visitor presses "try again".
  let release: (() => void) | null = null;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  await page.route(`${DEV_API_URL}/catalog`, async (route) => {
    if (first) {
      first = false;
      await held;
      return route.abort('timedout').catch(() => undefined);
    }
    return route.fallback();
  });
  await page.goto('/th/builder');
  const retry = page.getByRole('button', { name: th.Builder.retry });
  await expect(page.getByText(th.Builder.stuck)).toBeVisible({ timeout: 20_000 });
  release!();
  await retry.click();
  await expect(page.getByRole('img', { name: SCENE })).toBeVisible({ timeout: 30_000 });
});

test('a WebGL context lost for good gets a new canvas, not a blank scene', async ({ page }) => {
  await page.goto('/th/builder');
  const scene = page.getByRole('img', { name: SCENE });
  await expect(scene).toBeVisible({ timeout: 30_000 });
  // (r3f puts the label on the canvas's wrapper)
  const canvas = scene.locator('canvas');
  await canvas.evaluate((canvas: HTMLCanvasElement) => {
    canvas.dataset.lost = '1';
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // and never restored
  });
  await expect(page.locator('canvas[data-lost]')).toHaveCount(0, { timeout: 10_000 });
  await expect(canvas).toBeVisible();
  expect(
    await canvas.evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      return gl !== null && !gl.isContextLost();
    }),
  ).toBe(true);
});
