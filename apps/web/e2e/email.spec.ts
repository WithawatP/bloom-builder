import { type AuthResponse, BRAND_NAME, type CatalogResponse } from '@bloom-builder/shared';
import { lastEmail, linkPath, signUp } from './accounts';
import { seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';
import { chooseOption } from './select';

// M5.2 (SPEC §6/§8): email confirmation before the first sign-in, forgot/reset password and
// back-office invitations, reading every link from the e2e api's in-memory outbox (GET /dev/outbox).

async function signIn(page: Page, email: string, password: string, next = '/builder') {
  await page.goto(`/en/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('guest → Order → sign up → confirm in another tab → checkout with the same bouquet', async ({
  page,
  context,
  request,
  api,
}, info) => {
  const mobile = info.project.name === 'mobile';
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const inStock = catalog.flowers.filter((f) => f.sellableStock >= 4);
  const flower = inStock[mobile ? 5 : 4] ?? inStock[0]!;
  const email = `email-order-${info.project.name}-${Date.now()}@example.com`;
  const password = 'email-e2e-password';

  await page.goto('/en/builder');
  const add = page.getByRole('button', { name: new RegExp(`^Add ${flower.name.en},`) });
  await add.click();
  await add.click();
  await expect(page.getByLabel(/2 of 6 stems/).first()).toBeVisible();

  await page.getByRole('button', { name: /^Order, total/ }).click();
  const gate = page.getByRole('dialog', { name: 'Sign in or sign up to order this bouquet' });
  await gate.getByRole('link', { name: 'Sign up' }).click();
  await page.getByLabel('Name').fill('Email Orderer');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/en\/check-email\?/);
  const sent = page.getByTestId('email-sent');
  await expect(sent).toContainText(email);
  await expect(sent).toContainText('spam');

  // Signing in before confirming: the password is right, but the email is not confirmed.
  await signIn(page, email, password);
  await expect(
    page.getByRole('alert').filter({ hasText: 'Email not confirmed yet' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/en\/login/);

  const mail = await lastEmail(request, api, email, 'verify_email');
  expect(mail.subject).toBe(`Confirm your email · ${BRAND_NAME}`);
  const tab = await context.newPage();
  await tab.goto(linkPath(mail.link));
  await expect(tab.getByTestId('email-verified')).toContainText('Welcome, Email Orderer');
  // Carries on by itself: builder → Order → checkout, with the guest's two stems.
  await expect(tab).toHaveURL(/\/en\/checkout$/, { timeout: 30_000 });
  await expect(tab.getByText(`${flower.name.en} ×2`).first()).toBeVisible();

  // The link worked once.
  await tab.goto(linkPath(mail.link));
  await expect(tab.getByRole('heading', { name: 'This link was already used' })).toBeVisible();
});

test('forgot password → reset link → signed in; the old password stops working', async ({
  page,
  request,
  api,
}, info) => {
  test.skip(info.project.name === 'mobile', 'one project is enough');
  const email = `email-reset-${Date.now()}@example.com`;
  await signUp(request, api, {
    email,
    password: 'old-password-1',
    name: 'Reset E2E',
    locale: 'en',
  });

  await page.goto('/en/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/\/en\/forgot-password/);
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await page.getByRole('button', { name: 'Send link' }).click();
  await expect(page.getByTestId('email-sent')).toContainText(email);

  const mail = await lastEmail(request, api, email, 'reset_password');
  await page.goto(linkPath(mail.link));
  await page.getByLabel('New password', { exact: true }).fill('new-password-2');
  await page.getByLabel('Confirm new password').fill('new-password-2');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('Your new password is set')).toBeVisible();
  await expect(page).toHaveURL(/\/en$/);

  const old = await request.post(`${api}/auth/login`, {
    data: { email, password: 'old-password-1' },
  });
  expect(old.status()).toBe(401);
  const fresh = await request.post(`${api}/auth/login`, {
    data: { email, password: 'new-password-2' },
  });
  expect(fresh.status()).toBe(200);
});

test('invite admins: a new person signs up through the link; a customer signs in and accepts', async ({
  page,
  browser,
  request,
  api,
}, info) => {
  test.skip(info.project.name === 'mobile', 'one project is enough');
  const admin = seedAdmin();
  const stamp = Date.now();

  // 1) A new person, invited from /admin/team.
  await signIn(page, admin.email, admin.password, '/admin/team');
  // The seeded admin's profile language is Thai, so sign-in lands on /th (the back office is
  // driven in Thai here; the invitees below use English).
  await expect(page).toHaveURL(/\/th\/admin\/team$/);
  await expect(page.getByRole('heading', { name: 'ทีมผู้ดูแล', level: 1 })).toBeVisible();
  const newcomer = `email-invite-new-${stamp}@example.com`;
  await page.getByRole('button', { name: 'เชิญผู้ดูแล' }).click();
  const dialog = page.getByRole('dialog', { name: 'เชิญผู้ดูแลใหม่' });
  await dialog.getByLabel('อีเมล', { exact: true }).fill(newcomer);
  await chooseOption(dialog.getByRole('combobox', { name: 'ภาษาของอีเมล' }), { value: 'en' });
  await dialog.getByRole('button', { name: 'ส่งคำเชิญ' }).click();
  await expect(page.getByText(`ส่งคำเชิญถึง ${newcomer} แล้ว`)).toBeVisible();
  await expect(page.getByRole('list', { name: /คำเชิญที่รออยู่/ })).toContainText(newcomer);

  const invite = await lastEmail(request, api, newcomer, 'admin_invite');
  const stranger = await browser.newContext({ baseURL: page.url() });
  const { DEV_API_URL, E2E_API_URL } = await import('./e2e-env');
  await stranger.route(`${DEV_API_URL}/**`, (route) =>
    route.continue({ url: E2E_API_URL + route.request().url().slice(DEV_API_URL.length) }),
  );
  const theirs = await stranger.newPage();
  await theirs.goto(linkPath(invite.link));
  await expect(theirs.getByRole('heading', { name: 'Join the shop team' })).toBeVisible();
  await expect(theirs.getByLabel('Email')).toHaveValue(newcomer);
  await theirs.getByLabel('Name').fill('Newcomer Admin');
  await theirs.getByLabel('Password', { exact: true }).fill('newcomer-password');
  await theirs.getByLabel('Confirm password').fill('newcomer-password');
  await theirs.getByRole('button', { name: 'Create account and accept' }).click();
  await expect(theirs).toHaveURL(/\/en\/admin$/, { timeout: 30_000 });
  await stranger.close();

  // 2) An existing customer, invited through the api.
  const customerEmail = `email-invite-customer-${stamp}@example.com`;
  await signUp(request, api, {
    email: customerEmail,
    password: 'customer-password',
    name: 'Customer To Admin',
    locale: 'en',
  });
  const adminAuth = (await (
    await request.post(`${api}/auth/login`, { data: admin })
  ).json()) as AuthResponse;
  const sent = await request.post(`${api}/admin/team/invites`, {
    headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
    data: { email: customerEmail, locale: 'en' },
  });
  expect(sent.status()).toBe(201);
  const customerInvite = await lastEmail(request, api, customerEmail, 'admin_invite');

  const other = await browser.newContext({ baseURL: page.url() });
  await other.route(`${DEV_API_URL}/**`, (route) =>
    route.continue({ url: E2E_API_URL + route.request().url().slice(DEV_API_URL.length) }),
  );
  const tab = await other.newPage();
  await tab.goto(linkPath(customerInvite.link));
  await expect(tab.getByText('This email already has an account')).toBeVisible();
  await tab.getByRole('link', { name: 'Sign in to accept' }).click();
  await expect(tab.getByLabel('Email')).toHaveValue(customerEmail);
  await tab.getByLabel('Password', { exact: true }).fill('customer-password');
  await tab.getByRole('button', { name: 'Sign in' }).click();
  await tab.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(tab).toHaveURL(/\/en\/admin$/, { timeout: 30_000 });
  await other.close();

  // Both appear as admins on the team page, with the log.
  await page.reload();
  const members = page.getByRole('list', { name: /^ผู้ดูแล/ });
  await expect(members).toContainText(newcomer);
  await expect(members).toContainText(customerEmail);
  await expect(page.getByText(`${customerEmail} เข้าร่วมทีม`).first()).toBeVisible();

  // The seeded admin is the owner here (OWNER_EMAIL in playwright.config.ts): badge, no remove.
  const ownerRow = members.getByRole('listitem').filter({ hasText: admin.email });
  await expect(ownerRow).toContainText('เจ้าของระบบ');
  await expect(ownerRow.getByRole('button')).toHaveCount(0);

  // Remove the customer again (asks first).
  await members
    .getByRole('listitem')
    .filter({ hasText: customerEmail })
    .getByRole('button', { name: /ถอดสิทธิ์/ })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'ถอดสิทธิ์' }).click();
  await expect(page.getByText('ถอดสิทธิ์ Customer To Admin แล้ว')).toBeVisible();
  await expect(members).not.toContainText(customerEmail);
});
