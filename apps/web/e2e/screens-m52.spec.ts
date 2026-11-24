import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  type AuthResponse,
  type CatalogResponse,
  type CheckoutResponse,
  deliveryDates,
} from '@bloom-builder/shared';
import { type EmailKind, lastEmail, linkPath, signUp } from './accounts';
import { seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';

// M5.2 review pack → docs/review/<branch>/<area>/<name>.png (gitignored):
//   SCREENS=1 pnpm --filter web e2e screens-m52            everything
//   SCREENS=1 pnpm --filter web e2e screens-m52 -g team    one area (auth, team, emails, customers)
// Thai UI. Pages on desktop (1440×900) and phone (Pixel 7); /admin/team also on both iPads.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch);

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

function shooter(page: Page, area: string, prefix = '') {
  const dir = join(root, area);
  mkdirSync(dir, { recursive: true });
  return async (name: string, fullPage = false) => {
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(dir, `${prefix}${name}.png`), fullPage });
  };
}

/** A canned AUTH_LINK_INVALID answer, to show the expired-link screens without waiting a day. */
async function expiredLink(page: Page, path: string, email: string) {
  await page.route(`**${path}`, (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'AUTH_LINK_INVALID',
        message: 'This link cannot be used',
        details: { reason: 'expired', email },
      }),
    }),
  );
}

test('m5.2 auth', async ({ page, request, api }, info) => {
  test.setTimeout(300_000);
  const shot = shooter(page, 'auth', `${info.project.name}-`);
  const stamp = `${info.project.name}-${Date.now()}`;
  const email = `m52-${stamp}@example.com`;
  const password = 'm52-password';

  // Sign up → check your email.
  await page.goto('/th/register');
  await page.getByLabel('ชื่อ').fill('มาลี ใจดี');
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByLabel('ยืนยันรหัสผ่าน').fill(password);
  await shot('01-register');
  await page.getByRole('button', { name: 'สมัครสมาชิก' }).click();
  await expect(page.getByTestId('email-sent')).toBeVisible();
  await shot('02-check-email', true);

  // Signing in before confirming.
  await page.goto('/th/login');
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page.getByText('ยังไม่ได้ยืนยันอีเมล').first()).toBeVisible();
  await shot('03-login-not-confirmed', true);

  // The link: confirmed; then the same link again (used); an expired one (canned answer).
  const mail = await lastEmail(request, api, email, 'verify_email');
  await page.goto(linkPath(mail.link));
  await expect(page.getByTestId('email-verified')).toBeVisible();
  await shot('04-email-confirmed');
  await page.goto(linkPath(mail.link));
  await expect(page.getByRole('heading', { name: 'ลิงก์นี้ใช้ไปแล้ว' })).toBeVisible();
  await shot('05-link-used');
  await expiredLink(page, '/auth/verify-email', email);
  await page.goto('/th/verify-email?token=expired-token-for-the-review-pack-000000000');
  await expect(page.getByRole('heading', { name: 'ลิงก์หมดอายุแล้ว' })).toBeVisible();
  await shot('06-link-expired');
  await page.unroute('**/auth/verify-email');

  // Forgot → sent → the reset link.
  await page.context().clearCookies();
  await page.goto(`/th/forgot-password?email=${encodeURIComponent(email)}`);
  await shot('07-forgot-password');
  await page.getByRole('button', { name: 'ส่งลิงก์' }).click();
  await expect(page.getByTestId('email-sent')).toBeVisible();
  await shot('08-forgot-sent', true);
  const reset = await lastEmail(request, api, email, 'reset_password');
  await page.goto(linkPath(reset.link));
  await page.getByLabel('รหัสผ่านใหม่', { exact: true }).fill('m52-new-password');
  await page.getByLabel('ยืนยันรหัสผ่านใหม่').fill('m52-new-password');
  await shot('09-reset-password');
  await expiredLink(page, '/auth/reset-password', email);
  await page.getByRole('button', { name: 'ตั้งรหัสผ่านใหม่' }).click();
  await expect(page.getByRole('heading', { name: 'ลิงก์หมดอายุแล้ว' })).toBeVisible();
  await shot('10-reset-expired');
});

test('m5.2 invite page', async ({ page, request, api }, info) => {
  test.setTimeout(240_000);
  const shot = shooter(page, 'invite', `${info.project.name}-`);
  const admin = seedAdmin();
  const adminAuth = (await (
    await request.post(`${api}/auth/login`, { data: admin })
  ).json()) as AuthResponse;
  const invite = async (email: string) => {
    const res = await request.post(`${api}/admin/team/invites`, {
      headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      data: { email, locale: 'th' },
    });
    expect(res.status()).toBe(201);
    return lastEmail(request, api, email, 'admin_invite');
  };
  const stamp = `${info.project.name}-${Date.now()}`;

  const newcomer = await invite(`m52-invite-new-${stamp}@example.com`);
  await page.goto(linkPath(newcomer.link));
  await expect(page.getByRole('heading', { name: 'คำเชิญเป็นผู้ดูแลร้าน' })).toBeVisible();
  await shot('01-invite-new-account', true);

  const existingEmail = `m52-invite-existing-${stamp}@example.com`;
  await signUp(request, api, {
    email: existingEmail,
    password: 'm52-password',
    name: 'สมชาย มีสุข',
    locale: 'th',
  });
  const existing = await invite(existingEmail);
  await page.goto(linkPath(existing.link));
  await expect(page.getByText('อีเมลนี้มีบัญชีอยู่แล้ว')).toBeVisible();
  await shot('02-invite-existing-account');
  await page.getByRole('link', { name: 'เข้าสู่ระบบเพื่อรับคำเชิญ' }).click();
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill('m52-password');
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page.getByRole('button', { name: 'รับคำเชิญ' })).toBeVisible();
  await shot('03-invite-accept');

  await page.goto('/th/invite?token=not-a-real-invitation-token-0000000000000');
  await expect(page.getByRole('heading', { name: 'ลิงก์คำเชิญไม่ถูกต้อง' })).toBeVisible();
  await shot('04-invite-invalid');
});

test('m5.2 team', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'every size from the desktop project');
  test.setTimeout(300_000);
  const shot = shooter(page, 'team');
  const admin = seedAdmin();
  const adminAuth = (await (
    await request.post(`${api}/auth/login`, { data: admin })
  ).json()) as AuthResponse;
  // A couple of open invitations (one expired-looking list stays honest: only real data).
  for (const name of ['ploy', 'nok']) {
    await request.post(`${api}/admin/team/invites`, {
      headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      data: { email: `m52-team-${name}-${Date.now()}@example.com`, locale: 'th' },
    });
  }

  await page.goto('/th/login?next=/admin/team');
  await page.getByLabel('อีเมล').fill(admin.email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL(/\/admin\/team$/);
  await page.waitForLoadState('networkidle');

  const sizes: [string, number, number][] = [
    ['desktop-1440x900', 1440, 900],
    ['ipad-1180x820', 1180, 820],
    ['ipad-820x1180', 820, 1180],
    ['phone-390x844', 390, 844],
  ];
  for (const [size, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'ทีมผู้ดูแล', level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shot(`${size}-1-team`, true);
    if (size === 'desktop-1440x900' || size === 'phone-390x844') {
      await page.getByRole('button', { name: 'เชิญผู้ดูแล' }).click();
      await page
        .getByRole('dialog', { name: 'เชิญผู้ดูแลใหม่' })
        .getByLabel('อีเมล', { exact: true })
        .fill('ploy.admin@example.com');
      await shot(`${size}-2-invite-dialog`);
      await page.keyboard.press('Escape');
    }
  }
});

test('m5.2 emails', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'once is enough');
  test.setTimeout(240_000);
  const shot = shooter(page, 'emails');
  const admin = seedAdmin();
  const adminAuth = (await (
    await request.post(`${api}/auth/login`, { data: admin })
  ).json()) as AuthResponse;
  const stamp = Date.now();

  for (const locale of ['th', 'en'] as const) {
    const email = `m52-mail-${locale}-${stamp}@example.com`;
    await request.post(`${api}/auth/register`, {
      data: {
        email,
        password: 'm52-password',
        name: locale === 'th' ? 'มาลี' : 'Malee',
        locale,
      },
    });
    // forgot-password counts against the one-email-a-minute limit (off in e2e).
    await request.post(`${api}/auth/forgot-password`, { data: { email } });
    const inviteEmail = `m52-mail-invite-${locale}-${stamp}@example.com`;
    await request.post(`${api}/admin/team/invites`, {
      headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      data: { email: inviteEmail, locale },
    });
    const kinds: [EmailKind, string][] = [
      ['verify_email', email],
      ['reset_password', email],
      ['admin_invite', inviteEmail],
    ];
    for (const [kind, to] of kinds) {
      const mail = await lastEmail(request, api, to, kind);
      for (const [device, width, height] of [
        ['phone', 390, 844],
        ['desktop', 900, 900],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.setContent(mail.html, { waitUntil: 'load' });
        await page.screenshot({
          path: join(root, 'emails', `${locale}-${kind}-${device}.png`),
          fullPage: true,
        });
      }
    }
  }
  expect(shot).toBeDefined();
});

/** Header-only PNG: enough for the api's snapshot check. */
const PNG =
  'data:image/png;base64,' +
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
    Buffer.from('IHDR'),
    Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0, 0, 0, 0, 0]),
  ]).toString('base64');

test('m5.2 customers', async ({ page, request, api }, info) => {
  test.skip(info.project.name !== 'desktop', 'both sizes from the desktop project');
  test.setTimeout(300_000);
  const shot = shooter(page, 'customers');
  const admin = seedAdmin();
  const adminAuth = (await (
    await request.post(`${api}/auth/login`, { data: admin })
  ).json()) as AuthResponse;
  const asAdmin = { Authorization: `Bearer ${adminAuth.accessToken}` };
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const flower = catalog.flowers.find((f) => f.sellableStock >= 2)!;
  const stamp = Date.now();

  // A sign-up that has not opened its link yet.
  await request.post(`${api}/auth/register`, {
    data: { email: `m52-pending-${stamp}@example.com`, password: 'm52-password', name: 'รอ ยืนยัน' },
  });

  /** A customer with an address and one delivered order. */
  async function customerWithOrder(tag: string) {
    const email = `m52-delete-${tag}-${stamp}@example.com`;
    const auth = await signUp(request, api, { email, password: 'm52-password', name: 'มาลี ใจดี' });
    const headers = { Authorization: `Bearer ${auth.accessToken}` };
    const [address] = (await (
      await request.post(`${api}/me/addresses`, {
        headers,
        data: {
          label: 'บ้าน',
          recipientName: 'มาลี ใจดี',
          recipientPhone: '0812345678',
          line1: '99/1 ซอยสุขุมวิท 21',
          subdistrict: 'แขวงคลองเตยเหนือ',
          district: 'เขตวัฒนา',
          province: 'bangkok',
          postcode: '10110',
        },
      })
    ).json()) as { id: string }[];
    const order = (await (
      await request.post(`${api}/checkout`, {
        headers,
        data: {
          stems: [{ flowerId: flower.id, slot: 3 }],
          paperId: catalog.papers[0]!.id,
          ribbonId: catalog.ribbons[0]!.id,
          addressId: address!.id,
          deliveryDate: deliveryDates()[1],
          deliverySlot: '12-15',
          snapshotImage: PNG,
        },
      })
    ).json()) as CheckoutResponse;
    await request.post(`${api}/payments/mock/${order.mockPaymentId}/succeed`, { headers });
    const steps = ['paid', 'preparing', 'out_for_delivery', 'delivered'];
    for (let i = 1; i < steps.length; i += 1) {
      await request.patch(`${api}/admin/orders/${order.orderId}/status`, {
        headers: asAdmin,
        data: { from: steps[i - 1], status: steps[i] },
      });
    }
    return { email, userId: auth.user.id, orderId: order.orderId };
  }

  await page.goto('/th/login?next=/admin/customers');
  await page.getByLabel('อีเมล').fill(admin.email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL(/\/admin\/customers$/);
  await page.waitForLoadState('networkidle');

  for (const [size, width, height] of [
    ['desktop-1440x900', 1440, 900],
    ['phone-390x844', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/th/admin/customers?verification=unverified');
    await expect(page.getByText('รอ ยืนยัน').filter({ visible: true }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shot(`${size}-1-unverified`, true);

    const customer = await customerWithOrder(size);
    await page.goto(`/th/admin/customers/${customer.userId}`);
    await expect(page.getByRole('button', { name: 'ลบบัญชี' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shot(`${size}-2-customer`, true);
    await page.getByRole('button', { name: 'ลบบัญชี' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(`พิมพ์ ${customer.email} เพื่อยืนยัน`).fill(customer.email);
    await shot(`${size}-3-delete-dialog`);
    await dialog.getByRole('button', { name: 'ลบบัญชีถาวร' }).click();
    await page.waitForURL(/\/admin\/customers$/);

    await page.goto(`/th/admin/orders/${customer.orderId}`);
    await expect(page.getByText('ลูกค้าที่ลบบัญชีแล้ว')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shot(`${size}-4-order-deleted-customer`, true);
  }
});
