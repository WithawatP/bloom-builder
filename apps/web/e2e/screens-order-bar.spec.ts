import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogResponse } from '@bloom-builder/shared';
import { expect, type Page, test } from './fixtures';
import { laneFlower } from './lanes';

// Order bar note review pack → docs/review/<branch>/order-bar/<width>-<locale>[-empty].png and a
// close-up <…>-bar.png (gitignored):   SCREENS=1 pnpm --filter web e2e screens-order-bar
// The builder's total bar with "delivery not included" under it, Thai and English: desktop at
// 1440, phones and wide portrait screens at 320, 375 and 768. Each shot also measures what the
// brief asks: the note centred on the whole bar (capsule + cart button), on one line, under the
// button, inside the screen, no horizontal scroll, and the bar in the same place with an empty
// bouquet and with two stems.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'order-bar');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface BarGeometry {
  /** The bar: the capsule with the cart button over its right end (the button's parent). */
  bar: Box;
  button: Box;
  /** The note's text (not its box). */
  note: Box;
  lineHeight: number;
  viewport: number;
  scrollWidth: number;
}

const centre = (b: Box) => (b.left + b.right) / 2;
const px = (n: number) => n.toFixed(1);

async function measure(page: Page): Promise<BarGeometry> {
  return page.evaluate(() => {
    const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    const note = document.getElementById('builder-total-note')!;
    const button = document.querySelector('button[aria-describedby="builder-total-note"]')!;
    const range = document.createRange();
    range.selectNodeContents(note);
    return {
      bar: box(button.parentElement!.getBoundingClientRect()),
      button: box(button.getBoundingClientRect()),
      note: box(range.getBoundingClientRect()),
      lineHeight: parseFloat(getComputedStyle(note).lineHeight),
      viewport: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
}

async function shoot(page: Page, name: string) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForTimeout(600); // the price glide and the badge pop
  await page.screenshot({ path: join(root, `${name}.png`) });
  // A close-up of the bar and the note under it.
  const g = await measure(page);
  const vw = page.viewportSize()!.width;
  const pad = 24;
  const x = Math.max(0, Math.min(g.bar.left, g.note.left) - pad);
  const right = Math.min(vw, Math.max(g.bar.right, g.note.right) + pad);
  const y = Math.max(0, g.bar.top - pad);
  await page.screenshot({
    path: join(root, `${name}-bar.png`),
    clip: { x, y, width: right - x, height: g.note.bottom + pad - y },
  });
}

test('order bar note centred on the whole bar', async ({ page, request, api }, info) => {
  test.setTimeout(300_000);
  const mobile = info.project.name === 'mobile';
  const widths = mobile ? [320, 375, 768] : [1440];
  mkdirSync(root, { recursive: true });
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const flower = laneFlower(catalog, 'sharedC', info.project.name);
  const report: string[] = [];

  for (const width of widths) {
    await page.setViewportSize({ width, height: mobile ? (width >= 768 ? 1024 : 812) : 900 });
    for (const locale of ['th', 'en'] as const) {
      await page.goto(`/${locale}/builder`);
      await page.evaluate(() => sessionStorage.clear());
      await page.reload();
      const name = `${width}-${locale}`;
      await expect(page.locator('#builder-total-note')).toBeAttached();
      await shoot(page, `${name}-empty`);
      const empty = await measure(page);

      const label = locale === 'th' ? `เพิ่ม${flower.name.th}` : `Add ${flower.name.en},`;
      const add = page.getByRole('button', { name: new RegExp(`^${label}`) }).first();
      await add.click();
      await add.click();
      await expect(page.getByTestId('stem-count-badge').first()).toHaveText('2');
      await shoot(page, name);
      const g = await measure(page);

      const off = centre(g.note) - centre(g.bar);
      report.push(
        `${name}: bar ${px(g.bar.left)}–${px(g.bar.right)} (centre ${px(centre(g.bar))}) · ` +
          `note ${px(g.note.left)}–${px(g.note.right)} (centre ${px(centre(g.note))}, off ${px(off)}) · ` +
          `empty bar ${px(empty.bar.left)}–${px(empty.bar.right)} / note centre ${px(centre(empty.note))} · ` +
          `height ${px(g.note.bottom - g.note.top)} (line ${g.lineHeight}) · ` +
          `button bottom ${px(g.button.bottom)} ≤ note top ${px(g.note.top)} · scrollWidth ${g.scrollWidth}/${g.viewport}`,
      );
      expect.soft(Math.abs(off), `${name}: centred on the bar`).toBeLessThanOrEqual(1);
      expect
        .soft(Math.abs(centre(empty.note) - centre(empty.bar)), `${name}: empty reason centred`)
        .toBeLessThanOrEqual(1);
      expect.soft(g.note.bottom - g.note.top, `${name}: one line`).toBeLessThan(g.lineHeight * 1.5);
      expect.soft(g.button.bottom, `${name}: under the button`).toBeLessThanOrEqual(g.note.top);
      expect.soft(g.note.left, `${name}: inside the screen`).toBeGreaterThanOrEqual(0);
      expect.soft(g.note.right, `${name}: inside the screen`).toBeLessThanOrEqual(g.viewport);
      expect.soft(g.scrollWidth, `${name}: no horizontal scroll`).toBeLessThanOrEqual(g.viewport);
      // The bar may grow with the price, but its right end (desktop) or centre (phones) stays put.
      if (mobile) {
        expect
          .soft(Math.abs(centre(g.bar) - centre(empty.bar)), `${name}: bar stays centred`)
          .toBeLessThanOrEqual(1);
      } else {
        expect
          .soft(Math.abs(g.bar.right - empty.bar.right), `${name}: bar's right end stays put`)
          .toBeLessThanOrEqual(1);
      }
      expect
        .soft(Math.abs(g.bar.top - empty.bar.top), `${name}: bar height stays`)
        .toBeLessThanOrEqual(1);
    }
  }
  console.log(report.join('\n'));
});
