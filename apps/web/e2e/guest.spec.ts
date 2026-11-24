import type { CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { expect, type Page, test } from './fixtures';
import { lastEmail, linkPath, signUp } from './accounts';

// The guest builder (M5.1, SPEC §6/§8): /builder without signing in works for everything but
// saving, ordering and the Preset tab, which open a "sign in or sign up" sheet. Signing in (or up)
// from there comes back to the same bouquet (sessionStorage) and carries on what was pressed.

/** An in-stock flower; each project uses a different one (lanes 6–7, after checkout-flow.ts). */
async function laneFlower(request: APIRequestContext, api: string, mobile: boolean) {
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const flower =
    catalog.flowers.filter((f) => f.sellableStock >= 4)[mobile ? 7 : 6] ??
    catalog.flowers.find((f) => f.sellableStock >= 4);
  expect(flower, 'a flower in stock in the test database').toBeDefined();
  return flower!;
}

async function arrangeTwo(page: Page, flowerName: string) {
  const add = page.getByRole('button', { name: new RegExp(`^Add ${flowerName},`) });
  await add.click();
  await add.click();
  await expect(page.getByLabel(/2 of 6 stems/).first()).toBeVisible();
}

test('guest arranges → Order → sign in → checkout with the same bouquet', async ({
  page,
  request,
  api,
}, info) => {
  const mobile = info.project.name === 'mobile';
  const flower = await laneFlower(request, api, mobile);
  const email = `guest-order-${info.project.name}-${Date.now()}@example.com`;
  const password = 'guest-e2e-password';
  await signUp(request, api, { email, password, name: 'Guest E2E', locale: 'en' });
  // (An address, so checkout can show one.)
  const auth = (await (
    await request.post(`${api}/auth/login`, { data: { email, password } })
  ).json()) as { accessToken: string };
  await request.post(`${api}/me/addresses`, {
    headers: { Authorization: `Bearer ${auth.accessToken}` },
    data: {
      label: 'Home',
      recipientName: 'Somchai Jaidee',
      recipientPhone: '0812345678',
      line1: '99/1 Soi Sukhumvit 21',
      subdistrict: 'แขวงคลองเตยเหนือ',
      district: 'เขตวัฒนา',
      province: 'bangkok',
      postcode: '10110',
    },
  });

  // The home page's main button goes straight to the builder; no sign-in on the way.
  await page.goto('/en');
  await page.getByRole('link', { name: 'Start arranging' }).first().click();
  await expect(page).toHaveURL(/\/en\/builder$/);
  // The header offers "Sign in" instead of the account menu.
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  await arrangeTwo(page, flower.name.en);

  // The Preset tab asks to sign in; "Keep arranging" closes the sheet, the bouquet stays.
  await page.getByRole('button', { name: 'Presets' }).click();
  const presetsGate = page.getByRole('dialog', { name: 'Sign in or sign up to see your presets' });
  await expect(presetsGate).toBeVisible();
  await presetsGate.getByRole('button', { name: 'Keep arranging' }).click();
  await expect(presetsGate).toBeHidden();

  // Order → the sheet → Sign in.
  await page.getByRole('button', { name: /^Order, total/ }).click();
  const gate = page.getByRole('dialog', { name: 'Sign in or sign up to order this bouquet' });
  await expect(gate).toBeVisible();
  await gate.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/en\/login\?next=/);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  // Straight on to checkout, with the bouquet arranged as a guest.
  await expect(page).toHaveURL(/\/en\/checkout$/, { timeout: 30_000 });
  await expect(page.getByRole('img', { name: 'Your bouquet' })).toBeVisible();
  await expect(page.getByText(`${flower.name.en} ×2`).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Deliver to' })).toContainText('Home');
});

test('guest → Save → sign up → confirm the email in a new tab → the save dialog, same bouquet', async ({
  page,
  context,
  request,
  api,
}, info) => {
  test.skip(info.project.name === 'mobile', 'one project is enough for the register path');
  const flower = await laneFlower(request, api, false);
  const email = `guest-save-${Date.now()}@example.com`;
  await page.goto('/en/builder');
  await arrangeTwo(page, flower.name.en);

  await page.getByTestId('preset-save').click();
  const gate = page.getByRole('dialog', { name: 'Sign in or sign up to save this bouquet' });
  await gate.getByRole('link', { name: 'Sign up' }).click();
  await expect(page).toHaveURL(/\/en\/register\?next=/);
  await page.getByLabel('Name').fill('Guest Saver');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('guest-e2e-password');
  await page.getByLabel('Confirm password').fill('guest-e2e-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  // M5.2: no session yet — "check your email".
  await expect(page).toHaveURL(/\/en\/check-email\?/);
  await expect(page.getByTestId('email-sent')).toContainText(email);
  await expect(page.getByRole('button', { name: /Send again in/ })).toBeDisabled();

  // The link opens in another tab (its own sessionStorage): the bouquet comes from the api.
  const mail = await lastEmail(request, api, email, 'verify_email');
  const tab = await context.newPage();
  await tab.goto(linkPath(mail.link));
  await expect(tab.getByTestId('email-verified')).toBeVisible();
  const save = tab.getByRole('dialog', { name: 'Save this bouquet' });
  await expect(save).toBeVisible({ timeout: 30_000 });
  await expect(tab).toHaveURL(/\/en\/builder$/);
  await expect(tab.getByLabel(/2 of 6 stems/).first()).toBeVisible();
  await save.getByRole('button', { name: 'Save' }).click();
  await expect(tab.getByText(/Saved/).first()).toBeVisible();
});
