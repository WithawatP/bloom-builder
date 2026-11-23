import type { CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { orderAndPay, signUpAndArrange } from './checkout-flow';
import { expect, test } from './fixtures';

// Checkout end to end (SPEC §5, M4) on the e2e api and test database (fixtures.ts), with the mock
// payment provider: sign in → arrange → Order → checkout → mock success → in /account/orders; and
// mock failure → not in /account/orders, stock back. The old /orders links redirect there.

/** Each test × project arranges a different flower (lanes 0–3, see checkout-flow.ts). */
const lane = (project: string, base: number) => base + (project === 'mobile' ? 1 : 0);

const stockOf = async (request: APIRequestContext, api: string, flowerId: string) =>
  ((await (await request.get(`${api}/catalog`)).json()) as CatalogResponse).flowers.find(
    (f) => f.id === flowerId,
  )!.sellableStock;

test('arrange → checkout → mock payment succeeds → listed in /account/orders', async ({
  page,
  request,
  api,
}, info) => {
  const { flowerId } = await signUpAndArrange(
    page,
    request,
    api,
    `ok-${info.project.name}`,
    lane(info.project.name, 0),
  );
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
  const { flowerId } = await signUpAndArrange(
    page,
    request,
    api,
    `fail-${info.project.name}`,
    lane(info.project.name, 2),
  );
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
