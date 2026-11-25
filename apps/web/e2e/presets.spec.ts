import type { CatalogResponse } from '@bloom-builder/shared';
import { expect, type Page, test } from './fixtures';
import { signUp } from './accounts';

// Presets end to end (SPEC §6, M3.4): sign in → arrange → save → clear → load back → delete.
// Runs on the e2e api and test database (fixtures.ts); every run registers its own customer.

async function stemCount(page: Page): Promise<string> {
  // Desktop dots "2 / 6 stems" or the mobile capsule, both labelled "2 of 6 stems".
  return (
    (await page
      .getByLabel(/of 6 stems/)
      .first()
      .getAttribute('aria-label')) ?? ''
  );
}

test('save a bouquet, clear it, load it back, delete it', async ({
  page,
  request,
  api: API,
}, info) => {
  const email = `presets-e2e-${info.project.name}-${Date.now()}@example.com`;
  const password = 'presets-e2e-password';
  await signUp(request, API, { email, password, name: 'Presets E2E', locale: 'en' });
  const catalog = (await (await request.get(`${API}/catalog`)).json()) as CatalogResponse;
  const [first, second] = catalog.flowers.filter((f) => f.sellableStock >= 2);
  expect(second, 'two flowers in stock').toBeDefined();

  // Sign in through the form; it sends us on to the builder.
  await page.goto('/en/login?next=/builder');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/en\/builder/);

  // Arrange two stems.
  await page.getByRole('button', { name: new RegExp(`^Add ${first!.name.en},`) }).click();
  await page.getByRole('button', { name: new RegExp(`^Add ${second!.name.en},`) }).click();
  await expect.poll(() => stemCount(page)).toBe('2 of 6 stems');

  // Save with the suggested name. Sounds played from here on (window bb:sound events).
  await page.evaluate(() => {
    const w = window as Window & { __sounds?: string[] };
    w.__sounds = [];
    window.addEventListener('bb:sound', (e) =>
      w.__sounds!.push((e as CustomEvent<{ name: string }>).detail.name),
    );
  });
  await page.getByRole('button', { name: 'Save this bouquet as a preset' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save this bouquet' });
  await expect(dialog.getByLabel('Bouquet name')).toHaveValue('My bouquet 1');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved “My bouquet 1”')).toBeVisible();
  // A short petal burst celebrates it (M5.4) with the flower chime — not the celebration sound,
  // which is kept for starting, ordering and paying — then clears itself away.
  await expect(page.locator('[data-testid="petal-burst"]')).toHaveCount(1);
  const sounds = await page.evaluate(() => (window as Window & { __sounds?: string[] }).__sounds);
  expect(sounds).toContain('chime');
  expect(sounds).not.toContain('celebrate');
  await expect(page.locator('[data-testid="petal-burst"]')).toHaveCount(0, { timeout: 5_000 });

  // Clear the bouquet (undo both stems).
  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.click();
  await undo.click();
  await expect.poll(() => stemCount(page)).toBe('0 of 6 stems');

  // Load it back from the Presets tab.
  await page.getByRole('button', { name: 'Presets', exact: true }).first().click();
  const card = page.getByRole('article', { name: 'My bouquet 1' });
  await expect(card.getByText('Ready')).toBeVisible();
  await card.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('Opened “My bouquet 1”')).toBeVisible();
  await expect.poll(() => stemCount(page)).toBe('2 of 6 stems');

  // Delete it (confirmed).
  await card.getByRole('button', { name: 'More actions for “My bouquet 1”' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Delete “My bouquet 1”?' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page.getByText('Deleted “My bouquet 1”')).toBeVisible();
  await expect(page.getByRole('article', { name: 'My bouquet 1' })).toHaveCount(0);
});
