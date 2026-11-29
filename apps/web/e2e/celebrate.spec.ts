import { orderAndPay, signUpAndArrange } from './checkout-flow';
import { DEV_API_URL } from './e2e-env';
import { expect, type Page, test } from './fixtures';
import { chooseOption } from './select';

// Celebrations (M5.4): the celebration sound + a petal burst when a "start arranging" button is
// pressed, when the api creates an order and when it is paid. Each moment plays once: a reload or
// Back never repeats it, a failed order never celebrates, and with sound off the petals still fall
// in silence. The page reports what it played through window events (bb:sound, bb:celebrate);
// bursts are counted as they are added to the page.

interface Seen {
  sounds: string[];
  celebrations: string[];
  bursts: number;
}

async function record(page: Page) {
  await page.addInitScript(() => {
    const seen = { sounds: [] as string[], celebrations: [] as string[], bursts: 0 };
    (window as Window & { __seen?: typeof seen }).__seen = seen;
    window.addEventListener('bb:sound', (e) =>
      seen.sounds.push((e as CustomEvent<{ name: string }>).detail.name),
    );
    window.addEventListener('bb:celebrate', (e) =>
      seen.celebrations.push((e as CustomEvent<{ event: string }>).detail.event),
    );
    new MutationObserver((records) => {
      for (const r of records) {
        r.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement && node.dataset.testid === 'petal-burst')
            seen.bursts += 1;
        });
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as Window & { __seen: Seen }).__seen);
const celebrateSounds = (s: Seen) => s.sounds.filter((name) => name === 'celebrate').length;

test.describe('celebrations', () => {
  test.beforeEach(async ({ page }) => {
    await record(page);
  });

  /** Opens the builder once first, so the dev server has compiled it before the timed hop. */
  const warmBuilder = (page: Page) => page.goto('/en/builder');

  test('"start arranging" celebrates once; the petals keep falling over the builder', async ({
    page,
  }) => {
    await warmBuilder(page);
    await page.goto('/en');
    await page.getByRole('link', { name: 'Start arranging' }).click();
    await expect(page).toHaveURL(/\/en\/builder/);
    // The burst lives in the layout's layer, so it is still falling on the new page.
    await expect(page.locator('#celebration-layer [data-testid="petal-burst"]')).toHaveCount(1);
    const after = await seen(page);
    expect(after.celebrations).toEqual(['start']);
    expect(celebrateSounds(after)).toBe(1);
    // The celebration replaces the click pop for that press.
    expect(after.sounds).not.toContain('pop');
    // Pointer-transparent, and removed when it ends.
    await expect(page.locator('#celebration-layer')).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('[data-testid="petal-burst"]')).toHaveCount(0, { timeout: 6_000 });

    // Back to the home page: nothing plays by itself.
    await page.goBack();
    await expect(page).toHaveURL(/\/en$/);
    await page.waitForTimeout(800);
    expect((await seen(page)).celebrations).toEqual(['start']);
  });

  test('with sound off the petals still fall, in silence', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bb_sound', 'off'));
    await page.goto('/en');
    await page.getByRole('link', { name: 'Start arranging' }).click();
    await expect(page).toHaveURL(/\/en\/builder/);
    const after = await seen(page);
    expect(after.celebrations).toEqual(['start']);
    expect(after.bursts).toBe(1);
    expect(after.sounds).toEqual([]);
  });

  test('order placed and paid celebrate once each; a reload or Back does not repeat them', async ({
    page,
    request,
    api,
  }, info) => {
    const mobile = info.project.name === 'mobile';
    await signUpAndArrange(
      page,
      request,
      api,
      `party-${info.project.name}`,
      'sharedB',
      info.project.name,
    );
    await orderAndPay(page, null, mobile);
    // The api created the order: celebrated as the payment page opens.
    await expect.poll(async () => (await seen(page)).celebrations).toEqual(['ordered']);

    await page.getByRole('button', { name: 'Simulate a successful payment' }).click();
    await expect(page.getByRole('heading', { name: 'Order placed' })).toBeVisible();
    await expect.poll(async () => (await seen(page)).celebrations).toEqual(['ordered', 'paid']);
    const paid = await seen(page);
    expect(celebrateSounds(paid)).toBe(2);
    expect(paid.bursts).toBe(2);

    // Reload the paid order: no celebration.
    await page.reload();
    // Now the plain order page (the success screen was for the visit from checkout).
    const heading = page.getByRole('heading', { name: /^Order BB-\d{8}-\d{4}$/ });
    await expect(heading).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(await seen(page)).toEqual({ sounds: [], celebrations: [], bursts: 0 });

    // Back to checkout and forward to the order again: still none.
    await page.goBack();
    await page.goForward();
    await expect(heading).toBeVisible();
    await page.waitForTimeout(1_500);
    const later = await seen(page);
    expect(later.celebrations).toEqual([]);
    expect(later.bursts).toBe(0);
  });

  test('an order the api refuses does not celebrate', async ({ page, request, api }, info) => {
    const mobile = info.project.name === 'mobile';
    // The refused order never reaches the api, so no stock moves.
    await signUpAndArrange(
      page,
      request,
      api,
      `refused-${info.project.name}`,
      'sharedC',
      info.project.name,
    );
    // The api answers the order with an error.
    await page.route(`${DEV_API_URL}/checkout`, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'Something went wrong' }),
          })
        : route.fallback(),
    );
    await page.getByRole('button', { name: /^Order, total/ }).click();
    await expect(page).toHaveURL(/\/en\/checkout/);
    if (mobile) {
      await page.getByRole('button', { name: 'Choose delivery date and time' }).click();
      const sheet = page.getByRole('dialog', { name: 'Delivery date and time' });
      await sheet.getByRole('radio', { name: '12:00–15:00' }).click();
      await sheet.getByRole('button', { name: 'Confirm' }).click();
    } else {
      await chooseOption(page.getByRole('combobox', { name: 'Time' }), { value: '12-15' });
    }
    const order = page.waitForResponse(
      (res) => res.url().endsWith('/checkout') && res.request().method() === 'POST',
    );
    await page
      .getByRole('button', { name: /^Pay ฿/ })
      .locator('visible=true')
      .click();
    expect((await order).status()).toBe(500);
    await expect(page.getByRole('alert').first()).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(/\/en\/checkout/);
    const after = await seen(page);
    expect(after.celebrations).toEqual([]);
    expect(celebrateSounds(after)).toBe(0);
    expect(after.bursts).toBe(0);
  });
});
