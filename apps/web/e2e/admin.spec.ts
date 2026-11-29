import { type CatalogResponse, type CheckoutResponse, deliveryDates } from '@bloom-builder/shared';
import type { APIRequestContext } from '@playwright/test';
import { DEV_API_URL, seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';
import { signUp } from './accounts';
import { laneFlower } from './lanes';

// Back office end to end (SPEC §8, M5) on the e2e api + test database: an admin receives a lot and
// the shop's stock goes up; an admin moves an order and the customer sees it in their timeline; an
// admin cancels an order and its stems go back; the owner deletes a customer and the order stays
// (M5.2). Desktop only (the admin works at a desk; phones
// are covered by the review screens), serial: the tests share one flower's stock figure.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'desktop only');

/** Header-only PNG: enough for the api's snapshot check. */
const PNG =
  'data:image/png;base64,' +
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
    Buffer.from('IHDR'),
    Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0, 0, 0, 0, 0]),
  ]).toString('base64');

async function catalogFlower(request: APIRequestContext, api: string) {
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  return { catalog, flower: laneFlower(catalog, 'admin', 'desktop') };
}

const stockOf = async (request: APIRequestContext, api: string, flowerId: string) =>
  ((await (await request.get(`${api}/catalog`)).json()) as CatalogResponse).flowers.find(
    (f) => f.id === flowerId,
  )!.sellableStock;

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/en/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  // Sign-in switches to the account's language (the seed admin's is Thai): come back in English
  // once that page has settled (a reload during its session restore would reuse the refresh token).
  await page.waitForLoadState('networkidle');
  await page.goto(`/en${next}`);
}

/** A customer with an address who has paid (mock) for 2 stems of `flowerId`. */
async function paidOrder(
  request: APIRequestContext,
  api: string,
  flowerId: string,
  catalog: CatalogResponse,
) {
  const email = `admin-e2e-${Date.now()}@example.com`;
  const password = 'admin-e2e-password';
  const auth = await signUp(request, api, {
    email,
    password,
    name: 'Admin E2E customer',
    locale: 'en',
  });
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  const [address] = (await (
    await request.post(`${api}/me/addresses`, {
      headers,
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
    })
  ).json()) as { id: string }[];
  const res = (await (
    await request.post(`${api}/checkout`, {
      headers,
      data: {
        stems: [
          { flowerId, slot: 3 },
          { flowerId, slot: 0 },
        ],
        paperId: catalog.papers[0]!.id,
        ribbonId: catalog.ribbons[0]!.id,
        addressId: address!.id,
        deliveryDate: deliveryDates()[1],
        deliverySlot: '12-15',
        snapshotImage: PNG,
      },
    })
  ).json()) as CheckoutResponse;
  expect(res.orderId).toBeTruthy();
  await request.post(`${api}/payments/mock/${res.mockPaymentId}/succeed`, { headers });
  return { orderId: res.orderId, orderNo: res.orderNo, email, password };
}

test('admin receives a lot → the shop’s stock goes up', async ({ page, request, api }) => {
  const { flower } = await catalogFlower(request, api);
  const before = await stockOf(request, api, flower.id);
  const admin = seedAdmin();
  await signIn(page, admin.email, admin.password, `/admin/flowers/${flower.id}`);

  await expect(page.getByRole('heading', { level: 1 })).toContainText(flower.name.en);
  await page.getByRole('button', { name: 'Receive a lot' }).click();
  const dialog = page.getByRole('dialog', { name: new RegExp(`Receive a lot: ${flower.name.en}`) });
  await dialog.getByLabel('Quantity (stems)').fill('7');
  await dialog.getByRole('button', { name: 'Receive', exact: true }).click();
  await expect(page.getByText(`Received 7 ${flower.name.en}`)).toBeVisible();
  // The new lot is in the table, recorded by the admin.
  await expect(page.getByRole('region', { name: /Lots/ })).toContainText('Admin');

  await expect.poll(() => stockOf(request, api, flower.id)).toBe(before + 7);
});

test('admin moves an order (confirmed) and steps it back → the customer sees the current status', async ({
  page,
  browser,
  request,
  api,
}) => {
  const { flower, catalog } = await catalogFlower(request, api);
  const order = await paidOrder(request, api, flower.id, catalog);
  const admin = seedAdmin();
  await signIn(page, admin.email, admin.password, '/admin/orders');

  // Found by its number in the list, opened from there.
  await page.getByRole('searchbox', { name: 'Search orders' }).fill(order.orderNo);
  // The search lands in the URL after a debounce (router.replace): wait for it, or it can replace
  // the order page the click just opened.
  await expect(page).toHaveURL(new RegExp(`q=${order.orderNo}`));
  await page.getByRole('link', { name: order.orderNo }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(order.orderNo);
  // Every step forward asks first (M5.1).
  await page.getByRole('button', { name: 'Start arranging' }).click();
  const confirm = page.getByRole('dialog', { name: `Change the status of ${order.orderNo}?` });
  await expect(confirm).toContainText('From “Paid” → “Preparing”');
  await confirm.getByRole('button', { name: 'Start arranging' }).click();
  await expect(page.getByText('Moved to “Preparing”')).toBeVisible();
  await page.getByRole('button', { name: 'Out for delivery' }).click();
  await page
    .getByRole('dialog', { name: `Change the status of ${order.orderNo}?` })
    .getByRole('button', { name: 'Out for delivery' })
    .click();
  await expect(page.getByText('Moved to “Out for delivery”')).toBeVisible();

  // Pressed by mistake: ⋯ → Correct status, one step back with a reason.
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Correct status' }).click();
  const revert = page.getByRole('dialog', { name: `Correct the status of ${order.orderNo}` });
  await revert.getByRole('button', { name: 'Back to “Preparing”' }).click();
  await expect(revert.getByText('Give a reason before stepping back')).toBeVisible();
  await revert.getByLabel('Reason').fill('Pressed by mistake');
  await revert.getByRole('button', { name: 'Back to “Preparing”' }).click();
  await expect(page.getByRole('button', { name: 'Out for delivery' })).toBeVisible();
  await expect(page.getByText('“Pressed by mistake”')).toBeVisible();

  const customer = await (await browser.newContext()).newPage();
  // A second browser context (the customer) needs the same reroute to the e2e api as fixtures.ts.
  await customer
    .context()
    .route(`${DEV_API_URL}/**`, (route) =>
      route.continue({ url: api + route.request().url().slice(DEV_API_URL.length) }),
    );
  await signIn(customer, order.email, order.password, `/account/orders/${order.orderId}`);
  await expect(customer.getByText('Preparing').first()).toBeVisible();
  // The customer's timeline follows the current status: no revert, nothing about the mistake.
  await expect(customer.getByText('Pressed by mistake')).toHaveCount(0);
  await expect(customer.getByText('Stepped back to')).toHaveCount(0);
  await customer.context().close();
});

test('admin cancels an order with a reason → stems go back, refund flagged', async ({
  page,
  request,
  api,
}) => {
  const { flower, catalog } = await catalogFlower(request, api);
  const before = await stockOf(request, api, flower.id);
  const order = await paidOrder(request, api, flower.id, catalog);
  expect(await stockOf(request, api, flower.id)).toBe(before - 2);

  const admin = seedAdmin();
  await signIn(page, admin.email, admin.password, `/admin/orders/${order.orderId}`);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  const dialog = page.getByRole('dialog', { name: `Cancel ${order.orderNo}?` });
  // A reason is required.
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(dialog.getByText('Give a reason first')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Customer asked to cancel');
  await dialog.getByRole('button', { name: 'Cancel order' }).click();

  await expect(page.getByText(/Refund .* to the customer/)).toBeVisible();
  await expect(page.getByText('Cancelled because: Customer asked to cancel')).toBeVisible();
  await expect.poll(() => stockOf(request, api, flower.id)).toBe(before);

  // Listed under "Refund owed". (With its number too: every run leaves refunds owed in the test
  // database, and the list shows 20 a page, by delivery date — a new one may be on page 2.)
  await page.goto(`/en/admin/orders?needsRefund=true&q=${order.orderNo}`);
  await expect(page.getByRole('link', { name: order.orderNo })).toBeVisible();
});

test('the owner deletes a customer with a delivered order → the order shows a deleted customer', async ({
  page,
  request,
  api,
}) => {
  const { flower, catalog } = await catalogFlower(request, api);
  const order = await paidOrder(request, api, flower.id, catalog);
  // The seeded admin is the owner here (OWNER_EMAIL in playwright.config.ts).
  const admin = seedAdmin();
  const auth = (await (await request.post(`${api}/auth/login`, { data: admin })).json()) as {
    accessToken: string;
  };
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  const steps = ['paid', 'preparing', 'out_for_delivery', 'delivered'];
  for (let i = 1; i < steps.length; i += 1) {
    const res = await request.patch(`${api}/admin/orders/${order.orderId}/status`, {
      headers,
      data: { from: steps[i - 1], status: steps[i] },
    });
    expect(res.status()).toBe(200);
  }
  const customerId = (
    (await (await request.get(`${api}/admin/orders/${order.orderId}`, { headers })).json()) as {
      customer: { id: string };
    }
  ).customer.id;

  await signIn(page, admin.email, admin.password, `/admin/customers/${customerId}`);
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('dialog', { name: /Delete .*account\?/ });
  await expect(dialog).toContainText('1 order stays');
  const confirm = dialog.getByRole('button', { name: 'Delete permanently' });
  // The button works only once the account's email is typed.
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(`Type ${order.email} to confirm`).fill('someone-else@example.com');
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(`Type ${order.email} to confirm`).fill(order.email);
  await confirm.click();

  // The toast shows as the page heads back to the list, for 3 s: look for it first, so a slow
  // route compile under `next dev` cannot outlast it (#10).
  await expect(page.getByText('Account deleted · 1 order kept')).toBeVisible();
  await expect(page).toHaveURL(/\/en\/admin\/customers$/);
  await page.goto(`/en/admin/orders/${order.orderId}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(order.orderNo);
  await expect(page.getByText('Deleted customer')).toBeVisible();
});
