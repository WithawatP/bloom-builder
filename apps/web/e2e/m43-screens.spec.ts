import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AuthResponse, CatalogResponse, CheckoutResponse } from '@bloom-builder/shared';
import { expect, type Page, test } from './fixtures';

// Review pack for M4.3 (fixes after the M4.2 review + dragging flower cards onto the bouquet), Thai,
// desktop (1440×900) and mobile (375×812):
//   SCREENS=1 SCREENS_TAG=after pnpm --filter web e2e m43-screens
// Saved to docs/review/<branch>/m4.3/<tag>/<project>-<item>-*.png (gitignored). Steps that only
// exist after M4.3 are skipped softly, so the same spec also records the "before" pictures.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const tag = process.env.SCREENS_TAG ?? 'after';
const out = join(repo, 'docs', 'review', branch, 'm4.3', tag);

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

const address = {
  label: 'บ้านแม่',
  recipientName: 'สมศรี ใจดี',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok',
  postcode: '10110',
};

/** Tomorrow in Asia/Bangkok (the earliest delivery date). */
function tomorrow(): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** Runs an optional step; a step that does not exist in this version of the UI is skipped. */
async function soft(name: string, step: () => Promise<void>): Promise<void> {
  try {
    await step();
  } catch (error) {
    console.log(`[${tag}] skipped ${name}: ${(error as Error).message.split('\n')[0]}`);
  }
}

/** How many of each clickable kind show which cursor (item 3), for the page now open. */
function cursorCensus(page: Page) {
  return page.evaluate(() => {
    const kinds: Record<string, string> = {
      button: 'button:not(:disabled)',
      'button:disabled': 'button:disabled',
      'a[href]': 'a[href]',
      '[role=button]': '[role=button]',
      'label (input)': 'label:has(input), label[for]',
      select: 'select',
      summary: 'summary',
    };
    const census: Record<string, Record<string, number>> = {};
    for (const [kind, selector] of Object.entries(kinds)) {
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        if (!el.checkVisibility()) continue;
        const cursor = getComputedStyle(el).cursor;
        census[kind] ??= {};
        census[kind][cursor] = (census[kind][cursor] ?? 0) + 1;
      }
    }
    return census;
  });
}

type Targets = {
  bouquet: { x: number; y: number };
  slots: { slot: number; x: number; y: number; empty: boolean }[];
};

test('M4.3 review screens', async ({ page, request, api }, info) => {
  test.setTimeout(420_000);
  mkdirSync(out, { recursive: true });
  const mobile = info.project.name === 'mobile';
  if (mobile) await page.setViewportSize({ width: 375, height: 812 });
  await page.context().addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal { display: none !important; }';
      document.head.append(style);
    });
  });
  const shot = (name: string, fullPage = false) =>
    page.screenshot({ path: join(out, `${info.project.name}-${name}.png`), fullPage });
  const cursors: Record<string, unknown> = {};

  // ---- 0. home hero: the still until the first interaction, then a cross-fade to 3D ----
  await page.goto('/th');
  await page.waitForTimeout(150);
  await shot('0-home-loading');
  await page.waitForTimeout(6000);
  const idleState = await page.locator('[data-hero-scene]').getAttribute('data-hero-scene');
  await shot('0-home-idle-6s');
  console.log(`[${tag}] hero after 6 s without input: ${idleState}`);
  cursors.home = await cursorCensus(page);
  // First interaction: a pointer move (desktop) / a scroll (phone).
  if (mobile) await page.mouse.wheel(0, 40);
  else await page.mouse.move(700, 300, { steps: 4 });
  await soft('hero 3D after the first interaction', async () => {
    await expect(page.locator('[data-hero-scene="ready"]')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(120);
    await shot('0-home-crossfade');
    await page.waitForTimeout(1200);
  });
  if (mobile) await page.mouse.wheel(0, -40);
  await page.waitForTimeout(300);
  await shot('0-home-3d');

  // ---- data: a customer with two addresses and three paid orders (different totals) ----
  const stamp = `${info.project.name}-${Date.now()}`;
  const email = `m43-screens-${stamp}@example.com`;
  const password = 'm43-screens-password';
  const auth = (await (
    await request.post(`${api}/auth/register`, {
      data: { email, password, name: 'ลูกค้ารีวิว', locale: 'th' },
    })
  ).json()) as AuthResponse;
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  const [home] = (await (
    await request.post(`${api}/me/addresses`, { headers, data: address })
  ).json()) as { id: string }[];
  await request.post(`${api}/me/addresses`, {
    headers,
    data: { ...address, label: 'ที่ทำงาน', line1: '1 อาคารสาทรทาวเวอร์ ชั้น 12' },
  });
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const f = (slug: string) => catalog.flowers.find((x) => x.slug === slug)!.id;
  const still = (key: string) =>
    `data:image/webp;base64,${readFileSync(join(__dirname, '..', 'public', 'hero', `${key}.webp`)).toString('base64')}`;
  async function paidOrder(stems: [string, number][], picture: string) {
    const res = await request.post(`${api}/checkout`, {
      headers,
      data: {
        stems: stems.map(([slug, slot]) => ({ flowerId: f(slug), slot })),
        paperId: catalog.papers[0]!.id,
        ribbonId: catalog.ribbons[0]!.id,
        addressId: home!.id,
        deliveryDate: tomorrow(),
        deliverySlot: '12-15',
        snapshotImage: still(picture),
      },
    });
    expect(res.ok(), await res.text()).toBe(true);
    const order = (await res.json()) as CheckoutResponse;
    await request.post(`${api}/payments/mock/${order.mockPaymentId}/succeed`, { headers });
    return order;
  }
  // Oldest → newest: three stems, one stem, six stems (so every sort order differs).
  await paidOrder(
    [
      ['tulip', 1],
      ['rose-pink', 0],
      ['daisy', 3],
    ],
    'tulips-and-roses',
  );
  await paidOrder([['tulip-white', 3]], 'white-garden');
  const newest = await paidOrder(
    [
      ['tulip', 3],
      ['rose-pink', 0],
      ['tulip-white', 1],
      ['tulip', 5],
      ['hydrangea', 2],
      ['daisy', 4],
    ],
    'peach-tulips',
  );

  await page.goto('/th/login?next=/account/addresses');
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page).toHaveURL(/\/th\/account\/addresses/);

  // ---- 1. address card: the default badge at the right of the name row ----
  await expect(page.getByRole('article', { name: 'บ้านแม่' })).toBeVisible();
  await page.waitForTimeout(400);
  await shot('1-addresses');
  cursors.addresses = await cursorCensus(page);

  // ---- 6. modal: select text from inside and let go outside — stays open ----
  await page.getByRole('article', { name: 'บ้านแม่' }).getByRole('button', { name: 'แก้ไข' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(400);
  const title = (await dialog.getByRole('heading').first().boundingBox())!;
  await page.mouse.move(title.x + 4, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(title.x + title.width + 60, title.y + title.height / 2, { steps: 6 });
  // Out over the backdrop (above a desktop modal / above a phone sheet).
  await page.mouse.move(mobile ? 20 : 30, 10, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await shot('6-modal-select-out');
  const stillOpen = await dialog.isVisible();
  console.log(`[${tag}] modal open after a drag-select released on the backdrop: ${stillOpen}`);
  if (stillOpen) {
    // A real click on the backdrop still closes it.
    await page.mouse.click(mobile ? 20 : 30, 10);
    await page.waitForTimeout(400);
    console.log(`[${tag}] modal open after a backdrop click: ${await dialog.isVisible()}`);
  }

  // ---- 2. orders inside "my account" with a sort control ----
  await shot('2-header', false);
  await page.goto('/th/orders');
  await page.waitForTimeout(1500);
  console.log(`[${tag}] /th/orders → ${new URL(page.url()).pathname}`);
  await expect(page.getByText(newest.orderNo)).toBeVisible();
  await page.waitForTimeout(400);
  await shot('2-orders');
  cursors.orders = await cursorCensus(page);
  await soft('sort by price', async () => {
    await page.getByLabel('เรียงตาม').selectOption({ label: 'ราคาสูงสุด' }, { timeout: 3000 });
    await expect(page).toHaveURL(/sort=price_desc/);
    await page.waitForTimeout(800);
    await shot('2-orders-price-desc');
    await page.reload();
    await expect(page.getByLabel('เรียงตาม')).toHaveValue('price_desc');
    await page.getByLabel('เรียงตาม').selectOption({ label: 'เก่าสุด' });
    await page.waitForTimeout(800);
    await shot('2-orders-oldest');
    await page.getByLabel('เรียงตาม').selectOption({ label: 'ใหม่สุด' });
    await page.waitForTimeout(500);
  });
  await page.getByText(newest.orderNo).click();
  await expect(page.getByRole('heading', { name: /BB-/ }).first()).toBeVisible();
  await page.waitForTimeout(600);
  console.log(`[${tag}] order detail at ${new URL(page.url()).pathname}`);
  await shot('2-order-detail');
  if (mobile) {
    await page.getByRole('button', { name: 'ย้อนกลับ' }).click();
    await page.waitForTimeout(800);
    console.log(`[${tag}] ← from the detail → ${new URL(page.url()).pathname}`);
    await shot('2-order-detail-back');
  }
  await page.goto(`/th/orders/${newest.orderId}`);
  await page.waitForTimeout(1500);
  console.log(`[${tag}] /th/orders/:id → ${new URL(page.url()).pathname}`);
  if (mobile) {
    // ← on a detail opened straight from a link (no history): goes to the list.
    await page.evaluate(() => sessionStorage.removeItem('bb_nav_stack'));
    await page.reload();
    await page.getByRole('button', { name: 'ย้อนกลับ' }).click();
    await page.waitForTimeout(1000);
    console.log(`[${tag}] ← without history → ${new URL(page.url()).pathname}`);
  } else {
    await shot('2-header-detail');
  }

  // ---- 4. "ก้าน" → "ดอก" (builder counter, tile labels) ----
  await page.goto('/th/builder');
  for (const name of ['ทิวลิป', 'กุหลาบชมพู', 'ทิวลิปขาว', 'ไฮเดรนเยีย']) {
    await page.getByRole('button', { name: new RegExp(`^เพิ่ม${name} ฿`) }).click();
  }
  await page.waitForTimeout(2000);
  await shot('4-builder');
  cursors.builder = await cursorCensus(page);

  // ---- 5. desktop: drag a card onto the bouquet ----
  if (!mobile) {
    await soft('drag cards onto the bouquet', async () => {
      const targets = () =>
        page.evaluate(() =>
          (window as { __bbBouquetTargets?: () => Targets }).__bbBouquetTargets!(),
        );
      const tile = (name: string) =>
        page.getByRole('button', { name: new RegExp(`^เพิ่ม${name} ฿`) });
      async function pick(name: string) {
        const box = (await tile(name).boundingBox({ timeout: 2000 }))!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 - 30, box.y + box.height / 2 - 10, {
          steps: 4,
        });
      }
      // Canvas cursor over a stem: grab.
      const first = (await targets()).slots.find((s) => !s.empty)!;
      await page.mouse.move(first.x, first.y);
      await page.waitForTimeout(200);
      cursors.sceneStem = await page.evaluate(
        () => getComputedStyle(document.querySelector('canvas')!).cursor,
      );

      // a) onto an empty slot (four stems: two empty slots show faint rings)
      await pick('เดซี่');
      const empty = (await targets()).slots.find((s) => s.empty)!;
      await page.mouse.move(empty.x + 40, empty.y + 60, { steps: 12 });
      await page.waitForTimeout(300);
      await shot('5-drag-over-bouquet');
      await page.mouse.move(empty.x, empty.y, { steps: 6 });
      await page.waitForTimeout(300);
      await shot('5-drag-empty-slot');
      await page.mouse.up();
      await page.waitForTimeout(1600);
      await shot('5-dropped-in-slot');

      // b) onto a stem: replaces it (one undo step)
      await pick('ทิวลิปขาว');
      const stem = (await targets()).slots.find((s) => !s.empty && s.slot === 0)!;
      await page.mouse.move(stem.x, stem.y, { steps: 14 });
      await page.waitForTimeout(300);
      await shot('5-drag-replace');
      await page.mouse.up();
      await page.waitForTimeout(1600);
      await shot('5-replaced');

      // c) let go outside the bouquet: cancelled
      await pick('เดซี่');
      await page.mouse.move(80, 500, { steps: 10 });
      await page.waitForTimeout(200);
      await shot('5-drag-outside');
      await page.mouse.up();
      await page.waitForTimeout(600);

      // d) full bouquet: the card shakes + a toast
      await tile('ทิวลิป').click();
      await page.waitForTimeout(1500);
      await pick('เดซี่');
      // On the paper below the heads (the bouquet, not a stem): no free slot left.
      const all = await targets();
      const lowest = Math.max(...all.slots.map((s) => s.y));
      await page.mouse.move(all.bouquet.x, lowest + 70, { steps: 10 });
      await page.waitForTimeout(200);
      await shot('5-drag-full');
      await page.mouse.up();
      await page.waitForTimeout(250);
      await shot('5-full-shake');
      await page.waitForTimeout(1500);
    });
  }

  // ---- 4. checkout: "ในช่อนี้ · n ดอก" ----
  await page.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }).click();
  await expect(page).toHaveURL(/\/th\/checkout/);
  await page.waitForTimeout(1000);
  await shot('4-checkout');
  cursors.checkout = await cursorCensus(page);

  await page.goto('/th/account/profile');
  await expect(page.getByRole('heading', { name: 'ข้อมูลส่วนตัว' })).toBeVisible();
  await page.waitForTimeout(400);
  cursors.profile = await cursorCensus(page);
  writeFileSync(
    join(out, `${info.project.name}-3-cursors.json`),
    `${JSON.stringify(cursors, null, 2)}\n`,
  );
});
