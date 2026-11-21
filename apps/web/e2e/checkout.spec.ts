import type { CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { expect, type Page, test } from './fixtures';

// Checkout end to end (SPEC §5, M4) on the e2e api and test database (fixtures.ts), with the mock
// payment provider: sign in → arrange → Order → checkout → mock success → in /account/orders; and
// mock failure → not in /account/orders, stock back. The old /orders links redirect there.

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

async function signUpAndArrange(
  page: Page,
  request: APIRequestContext,
  api: string,
  tag: string,
): Promise<{ flowerId: string; catalog: CatalogResponse }> {
  const email = `checkout-${tag}-${Date.now()}@example.com`;
  const password = 'checkout-e2e-password';
  const auth = (await (
    await request.post(`${api}/auth/register`, {
      data: { email, password, name: 'Checkout E2E', locale: 'en' },
    })
  ).json()) as { accessToken: string };
  await request
    .post(`${api}/me/addresses`, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
      data: address,
    })
    .then((res) => expect(res.status()).toBe(201));
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  // Each test × project arranges a different flower, so parallel workers never touch the same
  // stock figure.
  const lane = (tag.startsWith('fail') ? 2 : 0) + (tag.endsWith('mobile') ? 1 : 0);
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

async function orderAndPay(
  page: Page,
  outcome: 'success' | 'failure',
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
    await page.getByRole('combobox', { name: 'Time' }).selectOption('12-15');
  }
  await expect(missing).toBeHidden();
  await pay.click();

  await expect(page).toHaveURL(/\/en\/account\/orders\/[a-f\d]{24}$/);
  const orderId = page.url().split('/').pop()!;
  await expect(page.getByRole('img', { name: /Test QR code/ })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/Stems held for 1[45]:\d\d/);
  await page
    .getByRole('button', {
      name: outcome === 'success' ? 'Simulate a successful payment' : 'Simulate a failed payment',
    })
    .click();
  return orderId;
}

const stockOf = async (request: APIRequestContext, api: string, flowerId: string) =>
  ((await (await request.get(`${api}/catalog`)).json()) as CatalogResponse).flowers.find(
    (f) => f.id === flowerId,
  )!.sellableStock;

test('arrange → checkout → mock payment succeeds → listed in /account/orders', async ({
  page,
  request,
  api,
}, info) => {
  const { flowerId } = await signUpAndArrange(page, request, api, `ok-${info.project.name}`);
  const before = await stockOf(request, api, flowerId);
  await orderAndPay(page, 'success', info.project.name === 'mobile');

  await expect(page.getByRole('heading', { name: 'Order placed' })).toBeVisible();
  const orderNo = (await page
    .getByText(/^BB-\d{8}-\d{4}$/)
    .first()
    .textContent())!;
  expect(await stockOf(request, api, flowerId)).toBe(before - 2);

  // The old address redirects to the new one.
  await page.goto('/en/orders');
  await expect(page).toHaveURL(/\/en\/account\/orders$/);
  await expect(page.getByRole('link', { name: new RegExp(orderNo) })).toBeVisible();
  await expect(page.getByText('Paid').first()).toBeVisible();

  // The builder was emptied for the next bouquet.
  await page.goto('/en/builder');
  await expect(page.getByLabel(/0 of 6 stems/).first()).toBeVisible();
});

test('mock payment fails → expired, not in /account/orders, stock returned', async ({
  page,
  request,
  api,
}, info) => {
  const { flowerId } = await signUpAndArrange(page, request, api, `fail-${info.project.name}`);
  const before = await stockOf(request, api, flowerId);
  await orderAndPay(page, 'failure', info.project.name === 'mobile');

  await expect(page.getByRole('heading', { name: 'Payment failed' })).toBeVisible();
  expect(await stockOf(request, api, flowerId)).toBe(before);

  await page.goto('/en/account/orders');
  await expect(page.getByText('You have no paid orders yet.')).toBeVisible();

  // The bouquet is still there to try again.
  await page.goto('/en/builder');
  await expect(page.getByLabel(/2 of 6 stems/).first()).toBeVisible();
});
