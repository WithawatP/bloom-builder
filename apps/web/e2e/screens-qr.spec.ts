import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Order } from '@bloom-builder/shared';
import { toString as qrSvg } from 'qrcode';
import { orderAndPay, signUpAndArrange } from './checkout-flow';
import { DEV_API_URL, E2E_API_URL } from './e2e-env';
import { expect, type Page, test } from './fixtures';

// M7.1 review pack → docs/review/<branch>/qr/<project>-<name>.png (gitignored):
//   SCREENS=1 pnpm --filter web e2e screens-qr
// The order page's PromptPay card in each state: test mode (mock provider, as Stripe sk_test_),
// live (the order answer rewritten to testMode=false with a stand-in Stripe image), preparing,
// time up, the mock's test page and the paid screen. Phones at 375px.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'qr');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

function shooter(page: Page, prefix: string) {
  mkdirSync(root, { recursive: true });
  return async (target: Page, name: string, fullPage = false) => {
    await target.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await target.waitForTimeout(400);
    await target.screenshot({ path: join(root, `${prefix}-${name}.png`), fullPage });
  };
}

/**
 * Rewrites GET /me/orders/:id answers (the page polls it) with `edit`. A page route runs before
 * the fixture's context route, so it sends the request to the e2e api itself.
 */
async function rewriteOrder(page: Page, edit: ((o: Order) => Order) | null) {
  await page.unroute('**/me/orders/*');
  if (!edit) return;
  await page.route('**/me/orders/*', async (route) => {
    const url = route.request().url().replace(DEV_API_URL, E2E_API_URL);
    const res = await route.fetch({ url });
    await route.fulfill({ response: res, json: edit((await res.json()) as Order) });
  });
}

test('PromptPay QR on the order page', async ({ page, request, api }, info) => {
  test.setTimeout(180_000);
  const mobile = info.project.name === 'mobile';
  const shot = shooter(page, info.project.name);
  if (mobile) await page.setViewportSize({ width: 375, height: 812 });

  await signUpAndArrange(
    page,
    request,
    api,
    `qr-${info.project.name}`,
    'sharedC',
    info.project.name,
  );
  const orderId = await orderAndPay(page, null, mobile);

  // Test mode, Thai and English.
  for (const locale of ['th', 'en'] as const) {
    await page.goto(`/${locale}/account/orders/${orderId}`);
    await expect(page.getByRole('img', { name: /QR ทดสอบ|Test QR code/ })).toBeVisible();
    await shot(page, `${locale}-test-mode`);
    await shot(page, `${locale}-test-mode-full`, true);
  }

  // Live: Stripe's image (a stand-in here) and, on phones, "Save QR".
  const stripeImage = await qrSvg('00020101021230570016A000000677010112011501075360001028602', {
    type: 'svg',
    margin: 2,
  });
  await page.route('https://qr.stripe.com/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: stripeImage }),
  );
  await rewriteOrder(page, (o) => ({
    ...o,
    payment: {
      ...o.payment,
      qr: {
        imageUrlPng: 'https://qr.stripe.com/review.png',
        imageUrlSvg: 'https://qr.stripe.com/review.svg',
        hostedInstructionsUrl: 'https://payments.stripe.com/promptpay/instructions/review',
        expiresAt: null,
        testMode: false,
      },
    },
  }));
  await page.goto(`/th/account/orders/${orderId}`);
  await expect(page.getByRole('img', { name: /QR พร้อมเพย์ ยอด/ })).toBeVisible();
  await shot(page, 'th-live');

  // Preparing (the api has no QR yet) and time up.
  await rewriteOrder(page, (o) => ({ ...o, payment: { ...o.payment, qr: null } }));
  await page.goto(`/th/account/orders/${orderId}`);
  await expect(page.getByText('กำลังเตรียม QR…')).toBeVisible();
  await shot(page, 'th-preparing');
  await rewriteOrder(page, (o) => ({
    ...o,
    reservationExpiresAt: new Date(Date.now() - 1000).toISOString(),
  }));
  await page.goto(`/th/account/orders/${orderId}`);
  await expect(page.getByRole('timer')).toContainText('หมดเวลา');
  await shot(page, 'th-time-up');
  await rewriteOrder(page, null);

  // The mock's test page (what the phone camera opens), then paid.
  await page.goto(`/th/account/orders/${orderId}`);
  const link = page.getByRole('link', { name: /^จำลองการสแกน/ }).locator('visible=true');
  const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  if (mobile) await popup.setViewportSize({ width: 375, height: 812 });
  await expect(popup.getByRole('button', { name: /จำลองจ่ายสำเร็จ/ })).toBeVisible();
  await shot(popup, 'mock-scan-page');
  await popup.getByRole('button', { name: /จำลองจ่ายสำเร็จ/ }).click();
  await expect(popup.getByRole('status')).toBeVisible();
  await shot(popup, 'mock-scan-paid');
  await popup.close();
  await expect(page.getByRole('heading', { name: 'สั่งซื้อสำเร็จ' })).toBeVisible();
  await page.waitForTimeout(1500); // petals settle
  await shot(page, 'th-paid');
});
