import type { CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { expect, type Page } from './fixtures';
import { signUp } from './accounts';
import { chooseOption } from './select';

// The checkout flow shared by checkout.spec.ts and stripe-js.spec.ts (a helper module, not a spec,
// so importing it does not register tests twice): a fresh customer with a default address arranges
// two stems in the builder; then Order → checkout → the mock payment screen.

const address = {
  label: 'Home',
  recipientName: 'Somchai Jaidee',
  recipientPhone: '0812345678',
  line1: '99/1 Soi Sukhumvit 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok',
  postcode: '10110',
};

const pathumAddress = {
  label: 'Condo',
  recipientName: 'Somying Jaidee',
  recipientPhone: '0898765432',
  line1: '88 Phahonyothin Road',
  subdistrict: 'ตำบลคลองหนึ่ง',
  district: 'อำเภอคลองหลวง',
  province: 'pathum_thani',
  postcode: '12120',
};

/**
 * `lane` picks which in-stock flower to arrange, so specs running in parallel workers never touch
 * the same stock figure: checkout.spec uses 0–3, stripe-js.spec 4–5.
 */
export async function signUpAndArrange(
  page: Page,
  request: APIRequestContext,
  api: string,
  tag: string,
  lane: number,
  /** `defaultProvince: 'pathum_thani'`: the default address ("Condo") is there, plus "Home" in Bangkok. */
  options: { defaultProvince?: 'bangkok' | 'pathum_thani' } = {},
): Promise<{ flowerId: string; catalog: CatalogResponse }> {
  const email = `checkout-${tag}-${Date.now()}@example.com`;
  const password = 'checkout-e2e-password';
  const auth = await signUp(request, api, { email, password, name: 'Checkout E2E', locale: 'en' });
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  if (options.defaultProvince === 'pathum_thani') {
    // The first address saved is the default.
    await request
      .post(`${api}/me/addresses`, { headers, data: pathumAddress })
      .then((res) => expect(res.status()).toBe(201));
  }
  await request
    .post(`${api}/me/addresses`, { headers, data: address })
    .then((res) => expect(res.status()).toBe(201));
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const flower = catalog.flowers.filter((f) => f.sellableStock >= 4)[lane];
  expect(flower, 'enough flowers in stock in the test database').toBeDefined();

  await page.goto('/en/login?next=/builder');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/en\/builder/);

  const add = page.getByRole('button', { name: new RegExp(`^Add ${flower!.name.en},`) });
  await add.click();
  await add.click();
  await expect(page.getByLabel(/2 of 6 stems/).first()).toBeVisible();
  return { flowerId: flower!.id, catalog };
}

/**
 * Order → checkout (with the missing-slot check) → pay → the mock payment screen, then settle it
 * (`outcome` null: stay on the payment screen). Returns the order id.
 */
export async function orderAndPay(
  page: Page,
  outcome: 'success' | 'failure' | null,
  mobile: boolean,
): Promise<string> {
  await page.getByRole('button', { name: /^Order, total/ }).click();
  await expect(page).toHaveURL(/\/en\/checkout/);
  await expect(page.getByRole('img', { name: 'Your bouquet' })).toBeVisible();
  // The default address is preselected.
  await expect(page.getByRole('region', { name: 'Deliver to' })).toContainText('Home');
  await page.getByLabel('Message on the card').fill('Happy birthday!');
  const pay = page.getByRole('button', { name: /^Pay ฿/ }).locator('visible=true');

  // Pay with no time slot: the missing field is listed by the button (one line in the phone bar)
  // and takes you to it.
  await pay.click();
  const missing = mobile
    ? page.getByRole('button', { name: 'Missing: delivery time' })
    : page.getByRole('button', { name: 'No delivery time chosen yet' });
  await expect(missing).toBeVisible();
  await missing.click();
  await expect(page.locator('[data-field="deliverySlot"]:focus')).toHaveCount(1);
  await expect(page).toHaveURL(/\/en\/checkout/);

  if (mobile) {
    await page.getByRole('button', { name: 'Choose delivery date and time' }).click();
    const sheet = page.getByRole('dialog', { name: 'Delivery date and time' });
    await sheet.getByRole('radio', { name: '12:00–15:00' }).click();
    await sheet.getByRole('button', { name: 'Confirm' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: /12:00–15:00/ })).toBeVisible();
  } else {
    await chooseOption(page.getByRole('combobox', { name: 'Time' }), { value: '12-15' });
  }
  await expect(missing).toBeHidden();
  await pay.click();

  await expect(page).toHaveURL(/\/en\/account\/orders\/[a-f\d]{24}$/);
  const orderId = page.url().split('/').pop()!;
  await expect(page.getByRole('img', { name: /Test QR code/ })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/Stems held for 1[45]:\d\d/);
  if (outcome === null) return orderId;
  await page
    .getByRole('button', {
      name: outcome === 'success' ? 'Simulate a successful payment' : 'Simulate a failed payment',
    })
    .click();
  return orderId;
}
