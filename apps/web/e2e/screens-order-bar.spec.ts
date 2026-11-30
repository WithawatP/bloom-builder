import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogResponse } from '@bloom-builder/shared';
import { expect, type Page, test } from './fixtures';
import { laneFlower } from './lanes';

// Order bar note review pack → docs/review/<branch>/order-bar/<width>-<locale>-<state>.png
// (gitignored):   SCREENS=1 pnpm --filter web e2e screens-order-bar
// The builder's total bar with "delivery not included" under the cart button, Thai and English:
// desktop at 1440, phones at 375 and 320. Each shot also measures what the brief asks: the note
// centred on the button, on one line, inside the screen, no horizontal scroll.
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'order-bar');

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');

interface BarGeometry {
  buttonCenter: number;
  noteCenter: number;
  noteLeft: number;
  noteRight: number;
  noteHeight: number;
  lineHeight: number;
  viewport: number;
  scrollWidth: number;
}

async function measure(page: Page): Promise<BarGeometry> {
  return page.evaluate(() => {
    const note = document.getElementById('builder-total-note')!;
    const button = document.querySelector('button[aria-describedby="builder-total-note"]')!;
    const b = button.getBoundingClientRect();
    // The text itself, not its box (the box is the button's width, the text may be wider).
    const range = document.createRange();
    range.selectNodeContents(note);
    const t = range.getBoundingClientRect();
    return {
      buttonCenter: b.left + b.width / 2,
      noteCenter: t.left + t.width / 2,
      noteLeft: t.left,
      noteRight: t.right,
      noteHeight: t.height,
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
  // A close-up of the bar: the button and the note under it.
  const bar = page.locator('#builder-total-note').locator('xpath=..');
  const box = (await bar.boundingBox())!;
  // The note may overflow the bar's box (it is centred on the button): crop to the wider of the two.
  const text = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('builder-total-note')!);
    const r = range.getBoundingClientRect();
    return { left: r.left, right: r.right };
  });
  const vw = page.viewportSize()!.width;
  const pad = 24;
  const x = Math.max(0, Math.min(box.x, text.left) - pad);
  const right = Math.min(vw, Math.max(box.x + box.width, text.right) + pad);
  await page.screenshot({
    path: join(root, `${name}-bar.png`),
    clip: { x, y: Math.max(0, box.y - pad), width: right - x, height: box.height + pad * 2 },
  });
}

test('order bar note centred on the cart button', async ({ page, request, api }, info) => {
  test.setTimeout(240_000);
  mkdirSync(root, { recursive: true });
  const mobile = info.project.name === 'mobile';
  const widths = mobile ? [375, 320] : [1440];
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const flower = laneFlower(catalog, 'sharedC', info.project.name);
  const report: string[] = [];

  for (const width of widths) {
    await page.setViewportSize({ width, height: mobile ? 812 : 900 });
    for (const locale of ['th', 'en'] as const) {
      await page.goto(`/${locale}/builder`);
      await page.evaluate(() => sessionStorage.clear());
      await page.reload();
      const name = `${width}-${locale}`;
      await expect(page.locator('#builder-total-note')).toBeAttached();
      if (!mobile) await shoot(page, `${name}-empty`);

      const label = locale === 'th' ? `เพิ่ม${flower.name.th}` : `Add ${flower.name.en},`;
      const add = page.getByRole('button', { name: new RegExp(`^${label}`) }).first();
      await add.click();
      await add.click();
      await expect(page.getByTestId('stem-count-badge').first()).toHaveText('2');
      await shoot(page, name);

      const g = await measure(page);
      report.push(
        `${name}: button centre ${g.buttonCenter.toFixed(1)} · note centre ${g.noteCenter.toFixed(1)} · ` +
          `note ${g.noteLeft.toFixed(1)}–${g.noteRight.toFixed(1)} of ${g.viewport} · ` +
          `height ${g.noteHeight.toFixed(1)} (line ${g.lineHeight}) · scrollWidth ${g.scrollWidth}`,
      );
      expect
        .soft(Math.abs(g.noteCenter - g.buttonCenter), `${name}: centred`)
        .toBeLessThanOrEqual(1);
      expect.soft(g.noteHeight, `${name}: one line`).toBeLessThan(g.lineHeight * 1.5);
      expect.soft(g.noteLeft, `${name}: inside the screen`).toBeGreaterThanOrEqual(0);
      expect.soft(g.noteRight, `${name}: inside the screen`).toBeLessThanOrEqual(g.viewport);
      expect.soft(g.scrollWidth, `${name}: no horizontal scroll`).toBeLessThanOrEqual(g.viewport);
    }
  }
  console.log(report.join('\n'));
});
