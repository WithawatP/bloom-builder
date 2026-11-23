import type { CatalogResponse } from '@bloom-builder/shared';
import { expect, type Page, test } from './fixtures';

// Desktop: drag a flower card from the picker onto the bouquet (M4.3, SPEC §6). One drag onto the
// empty bouquet adds the stem; a drag let go outside the bouquet adds nothing; a click still adds.
// Phones keep tapping, so this runs on the desktop project only.

test.skip(({ isMobile }) => isMobile, 'desktop only: phones tap the cards');

function stemCount(page: Page) {
  return page
    .getByLabel(/of 6 stems/)
    .first()
    .getAttribute('aria-label');
}

/** Presses on the card, moves (past the drag threshold) to (x, y) and lets go. */
async function dragCard(page: Page, card: ReturnType<Page['getByRole']>, x: number, y: number) {
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2 - 10, { steps: 3 });
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
}

test('drag a flower card onto the bouquet', async ({ page, request, api: API }) => {
  const email = `card-drag-e2e-${Date.now()}@example.com`;
  const password = 'card-drag-e2e-password';
  await request
    .post(`${API}/auth/register`, { data: { email, password, name: 'Drag E2E', locale: 'en' } })
    .then((res) => expect(res.status()).toBe(201));
  const catalog = (await (await request.get(`${API}/catalog`)).json()) as CatalogResponse;
  const [first, second] = catalog.flowers.filter((f) => f.sellableStock >= 2);
  expect(second, 'two flowers in stock').toBeDefined();

  await page.goto('/en/login?next=/builder');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/en\/builder/);
  await expect.poll(() => stemCount(page)).toBe('0 of 6 stems');

  const card = (name: string) => page.getByRole('button', { name: new RegExp(`^Add ${name},`) });
  // The scene is up once the bouquet registered its drop targets (a development-only hook on the
  // dev server the e2e run uses; it also says where the bouquet is on screen).
  await page.waitForFunction(() => '__bbBouquetTargets' in window, null, { timeout: 60_000 });
  const scene = (await page.locator('canvas').first().boundingBox())!;
  const centre = await page.evaluate(
    () =>
      (window as { __bbBouquetTargets?: () => { bouquet: { x: number; y: number } } })
        .__bbBouquetTargets!().bouquet,
  );

  // Let go outside the bouquet (over the category rail): nothing is added.
  await dragCard(page, card(first!.name.en), 40, scene.y + scene.height * 0.9);
  await page.waitForTimeout(400);
  await expect.poll(() => stemCount(page)).toBe('0 of 6 stems');

  // Onto the bouquet: one stem of that flower (the card shows it is in the bouquet).
  await dragCard(page, card(first!.name.en), centre.x, centre.y);
  await expect.poll(() => stemCount(page)).toBe('1 of 6 stems');
  await expect(card(first!.name.en)).toHaveAccessibleName(/, 1 in bouquet$/);

  // A click still adds (the drag did not swallow it).
  await card(second!.name.en).click();
  await expect.poll(() => stemCount(page)).toBe('2 of 6 stems');
});
