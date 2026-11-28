import type { CatalogResponse } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { orderAndPay, signUpAndArrange } from './checkout-flow';
import { DEV_API_URL } from './e2e-env';
import { expect, test } from './fixtures';

// Checkout end to end (SPEC §5, M4) on the e2e api and test database (fixtures.ts), with the mock
// payment provider: sign in → arrange → Order → checkout → mock success → in /account/orders; and
// mock failure → not in /account/orders, stock back. The old /orders links redirect there.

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
    'checkoutPaid',
    info.project.name,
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

  // The builder was emptied for the next bouquet. The success screen empties it right after it
  // shows; wait for that before leaving (#10).
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (JSON.parse(sessionStorage.getItem('bb_bouquet') ?? '{}') as { state?: { stems?: [] } })
            .state?.stems?.length ?? 0,
      ),
    )
    .toBe(0);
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
    'checkoutFailed',
    info.project.name,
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

test('a paused delivery zone: not preselected, explained on the card and by Pay, change address', async ({
  page,
  request,
  api,
}, info) => {
  const mobile = info.project.name === 'mobile';
  // Delivery to Pathum Thani paused — in this browser's catalog only, so the shared test database
  // (and other specs) keep both zones; the api's refusal is covered by its own e2e.
  await page.route(`${DEV_API_URL}/catalog`, async (route) => {
    const res = await route.fetch({ url: `${api}/catalog` });
    const catalog = (await res.json()) as CatalogResponse;
    await route.fulfill({
      response: res,
      json: {
        ...catalog,
        deliveryZones: catalog.deliveryZones.filter((z) => z.province !== 'pathum_thani'),
      },
    });
  });
  // A customer whose default address is in Pathum Thani, with a second one in Bangkok.
  await signUpAndArrange(
    page,
    request,
    api,
    `zone-${info.project.name}`,
    'checkoutPaid',
    info.project.name,
    {
      defaultProvince: 'pathum_thani',
    },
  );
  await page.getByRole('button', { name: /^Order, total/ }).click();
  await expect(page).toHaveURL(/\/en\/checkout/);

  // The default is not picked for them; the card says why.
  const card = page.getByRole('region', { name: 'Deliver to' });
  await expect(card).toContainText(
    'Your default address is in Pathum Thani, where delivery is paused for now.',
  );

  // Picking it anyway: marked in the picker, then explained under the card and by Pay.
  await card.getByRole('button', { name: 'Choose address' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose a delivery address' });
  await expect(picker.getByRole('radio', { name: /Condo/ }).locator('..')).toContainText(
    'Paused for now',
  );
  await picker.getByText('Condo').click();
  await expect(card).toContainText('Delivery to Pathum Thani is paused for now');
  const problem = mobile
    ? page.getByRole('button', {
        name: /Delivery to Pathum Thani is paused for now.*Change address/,
      })
    : page
        .getByRole('alert')
        .getByRole('button', { name: /Delivery to Pathum Thani is paused for now/ });
  await expect(problem).toBeVisible();
  // Pay does nothing while it is paused.
  await page
    .getByRole('button', { name: /^Pay ฿/ })
    .locator('visible=true')
    .click();
  await expect(page).toHaveURL(/\/en\/checkout/);

  // "Change address" opens the picker; Bangkok clears it.
  await problem.click();
  await picker.getByText('Home').click();
  await expect(card).not.toContainText('paused');
  await expect(problem).toBeHidden();
});
