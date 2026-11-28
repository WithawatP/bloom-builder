import { request as playwrightRequest } from '@playwright/test';
import { signUp } from './accounts';
import { DEV_API_URL } from './e2e-env';
import { expect, test } from './fixtures';

// #4: a reload can cut off the /auth/refresh answer after the api has already rotated the
// refresh token. The browser never stores the new cookie and sends the old one again from the
// reloaded page; the api's grace window must keep the session instead of revoking it.
test('a reload that loses the refresh answer keeps the user signed in', async ({
  page,
  request,
  api,
}, info) => {
  const email = `session-reload-${info.project.name}-${Date.now()}@example.com`;
  const password = 'session-reload-password';
  await signUp(request, api, { email, password, name: 'Reload E2E', locale: 'en' });

  await page.goto('/en/login?next=/account/profile');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/en\/account\/profile/);

  // The next refresh reaches the api (which rotates the token), but its answer never reaches the
  // page, as when the page reloads mid-request.
  const outside = await playwrightRequest.newContext();
  let cut: Promise<number> | null = null;
  await page.route(`${DEV_API_URL}/auth/refresh`, async (route) => {
    if (cut) return route.fallback();
    cut = (async () => {
      const headers = await route.request().allHeaders();
      const res = await outside.post(`${api}/auth/refresh`, {
        headers: { cookie: headers.cookie ?? '' },
      });
      await route.abort('connectionreset');
      return res.status();
    })();
    await cut;
  });
  await page.reload();
  await expect.poll(() => cut !== null).toBe(true);
  expect(await cut).toBe(200);
  await page.unroute(`${DEV_API_URL}/auth/refresh`);

  // The next page load sends the old cookie once more, within the window: the session survives,
  // and the token it gets back keeps rotating normally afterwards.
  await page.goto('/en/account/profile');
  await expect(page).toHaveURL(/\/en\/account\/profile/);
  await expect(page.getByLabel('Name')).toHaveValue('Reload E2E');
  await page.reload();
  await expect(page).toHaveURL(/\/en\/account\/profile/);
  await expect(page.getByLabel('Name')).toHaveValue('Reload E2E');
  await outside.dispose();
});
