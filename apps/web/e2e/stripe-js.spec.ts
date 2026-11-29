import type { ConsoleMessage, Request } from '@playwright/test';
import en from '../messages/en.json';
import { orderAndPay, signUpAndArrange } from './checkout-flow';
import { expect, test } from './fixtures';

// Stripe.js (js.stripe.com, and the m.stripe.network frames it opens) loads only on the payment
// screen of an order whose provider is `stripe` (lib/checkout/stripe.ts). Home, the builder,
// checkout and a mock-provider payment screen make no request to Stripe at all; when Stripe.js
// cannot load, the payment screen says so in the page's language, with a retry.

const isStripe = (url: string) => {
  try {
    return /(^|\.)stripe\.(com|network)$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

test('home, builder, checkout and a mock payment never request Stripe.js', async ({
  page,
  request,
  api,
}, info) => {
  const stripeRequests: string[] = [];
  page.on('request', (req: Request) => {
    if (isStripe(req.url())) stripeRequests.push(req.url());
  });
  const mobile = info.project.name === 'mobile';

  // Home, including the 3D hero that loads after the first interaction.
  await page.goto('/en');
  await page.mouse.move(200, 300);
  await page.mouse.move(400, 360);
  await page.mouse.wheel(0, 200);
  await page.waitForLoadState('networkidle');
  expect(stripeRequests, 'home').toEqual([]);

  // Builder.
  await signUpAndArrange(
    page,
    request,
    api,
    `stripejs-${info.project.name}`,
    'shared',
    info.project.name,
  );
  await page.waitForLoadState('networkidle');
  expect(stripeRequests, 'builder').toEqual([]);

  // Checkout, then the mock provider's payment screen.
  await orderAndPay(page, null, mobile);
  await page.waitForLoadState('networkidle');
  expect(stripeRequests, 'checkout and mock payment').toEqual([]);
});

test('a Stripe order whose Stripe.js fails to load shows a translated error', async ({
  page,
  request,
  api,
}, info) => {
  const mobile = info.project.name === 'mobile';
  await signUpAndArrange(
    page,
    request,
    api,
    `stripefail-${info.project.name}`,
    'shared',
    info.project.name,
  );
  const orderId = await orderAndPay(page, null, mobile);

  // Turn the pending order's payment into a Stripe one (what /checkout stores when the api runs
  // with PAYMENT_PROVIDER=stripe), with Stripe.js unreachable.
  const stripeRequests: string[] = [];
  await page.route(
    (url) => isStripe(url.href),
    (route) => {
      stripeRequests.push(route.request().url());
      return route.abort('blockedbyclient');
    },
  );
  const consoleNoise: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    const text = msg.text();
    if (
      (msg.type() === 'error' || msg.type() === 'warning') &&
      !/^Failed to load resource/.test(text)
    )
      consoleNoise.push(text);
  });
  page.on('pageerror', (error) => consoleNoise.push(String(error)));
  await page.evaluate((id) => {
    sessionStorage.setItem(
      'bb_payment',
      JSON.stringify({
        orderId: id,
        provider: 'stripe',
        clientSecret: 'pi_e2e_secret_e2e',
        mockPaymentId: null,
      }),
    );
  }, orderId);
  await page.reload();

  await expect(
    page.getByRole('alert').filter({ hasText: en.Payment.stripe.loadFailed }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: en.Payment.stripe.reload })).toBeVisible();
  await expect(page.getByRole('button', { name: en.Payment.stripe.pay })).toHaveCount(0);
  // With a publishable key the script was tried (and blocked); without one, nothing was requested.
  expect(stripeRequests.every((url) => url.startsWith('https://js.stripe.com/'))).toBe(true);
  expect(consoleNoise.filter((text) => /stripe/i.test(text))).toEqual([]);
});
