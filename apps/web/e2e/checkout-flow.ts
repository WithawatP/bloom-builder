import type { CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { expect, type Page } from './fixtures';
import { signUp } from './accounts';
import { type Lane, laneFlower } from './lanes';
import { chooseOption } from './select';

// The checkout flow shared by checkout.spec.ts and celebrate.spec.ts (a helper module, not a spec,
// so importing it does not register tests twice): a fresh customer with a default address arranges
// two stems in the builder; then Order → checkout → the payment screen with the mock provider's
// test QR (M7.1), settled from the test page its "simulate the scan" link opens.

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

/** `lane` (lanes.ts) picks the flower to arrange, so parallel tests never share a stock figure. */
export async function signUpAndArrange(
  page: Page,
  request: APIRequestContext,
  api: string,
  tag: string,
  lane: Lane,
  project: string,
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
  const flower = laneFlower(catalog, lane, project);

  await page.goto('/en/login?next=/builder');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/en\/builder/);

  const add = page.getByRole('button', { name: new RegExp(`^Add ${flower.name.en},`) });
  await add.click();
  await add.click();
  await expect(page.getByLabel(/2 of 6 stems/).first()).toBeVisible();
  return { flowerId: flower.id, catalog };
}

/**
 * Test mode (M7.1): "simulate the scan" opens the provider's test page in a new tab — the api's
 * mock page here, Stripe's hosted page in Stripe test mode — whose button settles the payment.
 * The order page in the first tab is left as it is (it polls).
 */
export async function simulateScan(
  page: Page,
  outcome: 'success' | 'failure',
  linkName: RegExp = /^Simulate the scan/,
): Promise<void> {
  const link = page.getByRole('link', { name: linkName }).locator('visible=true');
  const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  await popup
    .getByRole('button', {
      name: outcome === 'success' ? /Simulate a successful payment/ : /Simulate a failed payment/,
    })
    .click();
  await expect(popup.getByRole('status')).toBeVisible();
  await popup.close();
}

/**
 * Order → checkout (with the missing-slot check) → pay → the payment screen with its test QR,
 * then settle it through the test page (`outcome` null: stay on the payment screen). The page
 * must see the result by polling, without a reload. Returns the order id.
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
  // Drawn by the web from the test page's URL (not a Stripe image), with the amount and the timer.
  const qr = page.getByRole('img', { name: /Test QR code/ });
  await expect(qr).toBeVisible();
  await expect(qr).toHaveAttribute('data-qr-text', /\/payments\/mock\/mock_[a-f\d]{24}\/scan$/);
  await expect(page.getByText('Test mode', { exact: true })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/Stems held for 1[45]:\d\d/);
  if (outcome === null) return orderId;
  await page.evaluate(() => {
    (window as { bbNoReload?: boolean }).bbNoReload = true;
  });
  await simulateScan(page, outcome);
  await expect(
    page.getByRole('heading', { name: outcome === 'success' ? 'Order placed' : 'Payment failed' }),
  ).toBeVisible();
  // Seen by polling: still the same document.
  expect(await page.evaluate(() => (window as { bbNoReload?: boolean }).bbNoReload)).toBe(true);
  return orderId;
}
