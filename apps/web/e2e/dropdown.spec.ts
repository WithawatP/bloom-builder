import type { Address } from '@bloom-builder/shared';
import { signUp } from './accounts';
import { seedAdmin } from './e2e-env';
import { expect, type Page, test } from './fixtures';
import { chooseOption } from './select';

// The shared dropdown (components/ui/Dropdown.tsx + Menu.tsx, M5.4 polish) where it matters most:
// the address form (react-hook-form, inside a modal) and the back-office filters. Keyboard only,
// Esc closes just the list, the api receives the same values as with the old <select>, and the
// open list fits a 375px screen with 44px rows.

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/en/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  await page.waitForLoadState('networkidle');
  await page.goto(`/en${next}`);
}

/** The open list's box and its rows' heights. */
async function listGeometry(page: Page) {
  const list = page.locator('[role="listbox"][data-state="open"]');
  await expect(list).toBeVisible();
  // Let the opening spring settle before measuring.
  await page.waitForTimeout(450);
  const box = (await list.boundingBox())!;
  const rows = await list
    .getByRole('option')
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).offsetHeight));
  return { box, rows };
}

test.describe('shared dropdown (M5.4 polish)', () => {
  test('address form: chosen by keyboard, Esc closes only the list, the api gets the Thai values', async ({
    page,
    request,
    api,
    isMobile,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
    const email = `dropdown-${isMobile ? 'm' : 'd'}-${Date.now()}@example.com`;
    const password = 'dropdown-e2e-password';
    const auth = await signUp(request, api, {
      email,
      password,
      name: 'Dropdown E2E',
      locale: 'en',
    });
    await signIn(page, email, password, '/account/addresses');

    await page.getByRole('button', { name: 'Add address' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add delivery address' });
    await dialog.getByLabel('Address name').fill('Home');
    await dialog.getByLabel('Recipient name').fill('Dropdown E2E');
    await dialog.getByLabel('Recipient phone').fill('0812345678');
    await dialog.getByLabel('House no., building, soi, road').fill('99/1 Soi Sukhumvit 21');

    const province = dialog.getByRole('combobox', { name: 'Province' });
    await expect(dialog.getByRole('combobox', { name: 'District', exact: true })).toBeDisabled();
    await province.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('listbox', { name: 'Province' })).toBeVisible();
    // Esc: the list closes, the dialog stays, focus is back on the button.
    await page.keyboard.press('Escape');
    await expect(province).toHaveAttribute('aria-expanded', 'false');
    await expect(dialog).toBeVisible();
    await expect(province).toBeFocused();

    // ↓ opens on the first province (Bangkok), Enter chooses it.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(province).toHaveText('Bangkok');
    await expect(province).toBeFocused();

    // Tab to the district, type to find it, Enter.
    await page.keyboard.press('Tab');
    const district = dialog.getByRole('combobox', { name: 'District (khet)' });
    await expect(district).toBeFocused();
    await page.keyboard.type('Watt');
    await expect(district).toHaveAttribute('aria-expanded', 'true');
    // 50 districts: the open list fits the screen and its rows are tap-sized.
    const viewport = page.viewportSize()!;
    const { box, rows } = await listGeometry(page);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Enter');
    await expect(district).toHaveText('Watthana');

    await page.keyboard.press('Tab');
    const subdistrict = dialog.getByRole('combobox', { name: 'Subdistrict (khwaeng)' });
    await expect(subdistrict).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('Khlong Toei');
    await page.keyboard.press('Enter');
    await expect(subdistrict).toHaveText('Khlong Toei Nuea');
    await expect(dialog.getByLabel('Postcode')).toHaveValue('10110');

    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    const res = await request.get(`${api}/me/addresses`, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
    const [saved] = (await res.json()) as Address[];
    expect(saved).toMatchObject({
      province: 'bangkok',
      district: 'เขตวัฒนา',
      subdistrict: 'แขวงคลองเตยเหนือ',
      postcode: '10110',
    });
  });

  test('admin order filters: chosen by keyboard and by pointer, the api is asked for them', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the back office is checked at a desk');
    const admin = seedAdmin();
    await signIn(page, admin.email, admin.password, '/admin/orders');

    const status = page.getByRole('combobox', { name: 'Status' });
    await expect(status).toHaveText('All (paid)');
    await status.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox', { name: 'Status' })).toBeVisible();
    const asked = page.waitForRequest(
      (req) => req.url().includes('/admin/orders?') && req.url().includes('status=delivered'),
    );
    await page.keyboard.type('Deliv');
    await page.keyboard.press('Enter');
    await asked;
    await expect(page).toHaveURL(/status=delivered/);
    await expect(status).toHaveText('Delivered');
    await expect(status).toBeFocused();

    const askedProvince = page.waitForRequest((req) => req.url().includes('province=pathum_thani'));
    await chooseOption(page.getByRole('combobox', { name: 'Province' }), {
      label: 'Pathum Thani',
    });
    await askedProvince;
    await expect(page).toHaveURL(/province=pathum_thani/);
  });

  test('account menu: keyboard opens it on the first link, Esc puts focus back', async ({
    page,
    request,
    api,
    isMobile,
  }) => {
    test.skip(isMobile, 'phones get the account sheet instead of the dropdown');
    const email = `dropdown-menu-${Date.now()}@example.com`;
    const password = 'dropdown-e2e-password';
    await signUp(request, api, { email, password, name: 'Menu E2E', locale: 'en' });
    await signIn(page, email, password, '/account/profile');

    const account = page.getByRole('button', { name: 'Account' });
    await account.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Account' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'My orders' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: 'My presets' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(account).toBeFocused();
    await expect(account).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('[role="menu"]')).toHaveCount(0);
  });
});
