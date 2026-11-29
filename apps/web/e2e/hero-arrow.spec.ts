import { expect, test } from './fixtures';

// The desktop hero's curly arrow (#11, DESIGN.md §8): desktop only, decoration only (no pointer
// events, hidden from assistive tech), drawn again on hover of "continue from this bouquet",
// following the button and the bouquet when the window changes size.

test('the curly arrow: desktop only, out of the way, redrawn on hover, follows a resize', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/th');
  const arrow = page.locator('[data-hero-arrow]');
  await expect(arrow).toBeVisible();
  await expect(arrow).toHaveAttribute('aria-hidden', 'true');
  expect(await arrow.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');

  // Starts right of the button, ends left of the bouquet's middle.
  const button = page.getByRole('link', { name: 'จัดต่อจากช่อนี้' });
  const stage = page.locator('[data-hero-scene]');
  const ends = async () => {
    const line = arrow.locator('path').first();
    const box = await line.boundingBox();
    const b = await button.boundingBox();
    const s = await stage.boundingBox();
    return { box: box!, button: b!, stage: s! };
  };
  const wide = await ends();
  expect(wide.box.x).toBeGreaterThan(wide.button.x + wide.button.width);
  expect(wide.box.x + wide.box.width).toBeLessThan(wide.stage.x + wide.stage.width / 2);

  // A click on the button goes through the arrow.
  await expect(button).toBeEnabled();
  const hit = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.textContent ?? null,
    [wide.button.x + wide.button.width - 6, wide.button.y + wide.button.height / 2],
  );
  expect(hit).toContain('จัดต่อจากช่อนี้');

  // Hover: the line starts drawing again from nothing.
  await page.waitForTimeout(2500);
  await button.hover();
  const offset = await arrow
    .locator('path')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).strokeDashoffset));
  expect(offset).toBeGreaterThan(0.5);

  // A narrower window: the arrow moves with the button and the bouquet.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(async () => (await ends()).box.x).not.toBe(wide.box.x);
  const narrow = await ends();
  expect(narrow.box.x).toBeGreaterThan(narrow.button.x + narrow.button.width);

  // Phones and tablets: no arrow.
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(arrow).toHaveCount(0);
});

// The arrow keeps clear of every line of text and every button, at every desktop width, in both
// languages, and its tip stops just left of the bouquet at the flowers on top (upper 40% of the stage).
// Its shape follows the room right of the button: the long English button leaves little room at
// 1440 and 1920 (the arc over the lead), the Thai one plenty at 1920 (the dip under the button).
const SHAPES: Record<string, string> = { 'th-1920': 'dip', 'en-1440': 'arc', 'en-1920': 'arc' };
for (const locale of ['th', 'en'] as const) {
  test(`the curly arrow never touches the text (${locale})`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own viewports');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/${locale}`);
    for (const [width, height] of [
      [1024, 768],
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('[data-hero-arrow]')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const measure = () =>
        page.evaluate(() => {
          const drawn = document.querySelector<SVGPathElement>('[data-hero-arrow] path')!;
          // Measure a fresh copy: after its `d` changes, Chrome sometimes answers geometry queries
          // (getPointAtLength, getBoundingClientRect) on the old element from its previous shape,
          // though it paints the new one.
          const path = drawn.cloneNode() as SVGPathElement;
          drawn.after(path);
          const lines: DOMRect[] = [];
          const range = document.createRange();
          for (const el of document.querySelectorAll('[data-hero-text]')) {
            range.selectNodeContents(el);
            for (const r of range.getClientRects()) if (r.width && r.height) lines.push(r);
          }
          const matrix = path.getScreenCTM()!;
          const length = path.getTotalLength();
          const points = Array.from({ length: 301 }, (_, i) => {
            const { x, y } = path.getPointAtLength((length * i) / 300).matrixTransform(matrix);
            return { x, y };
          });
          const touching = points.filter((p) =>
            lines.some((r) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom),
          ).length;
          path.remove();
          const stage = document.querySelector('[data-hero-scene]')!.getBoundingClientRect();
          return {
            touching,
            tip: points.at(-1)!,
            stage: { left: stage.left, top: stage.top, width: stage.width, height: stage.height },
            // What the page looks like now: the line and every line of text.
            layout: JSON.stringify([
              drawn.getAttribute('d'),
              lines.map((r) => [r.x, r.y, r.width]),
            ]),
          };
        });
      // The arrow follows the new size (and the text's new lines) a frame or two later: wait until
      // the page holds still (the same line and text twice running), then check that state.
      let result = await measure();
      await expect
        .poll(async () => {
          const before = result.layout;
          result = await measure();
          return result.layout === before;
        })
        .toBe(true);
      expect(result.touching, `${width}px`).toBe(0);
      const shape = await page.locator('[data-hero-arrow]').getAttribute('data-hero-arrow');
      console.log(`${locale} ${width}: ${shape}`);
      if (SHAPES[`${locale}-${width}`])
        expect(shape, `${width}px`).toBe(SHAPES[`${locale}-${width}`]);
      const middle = result.stage.left + result.stage.width / 2;
      expect(result.tip.x, `${width}px`).toBeLessThan(middle);
      expect(result.tip.x, `${width}px`).toBeGreaterThan(middle - 0.3 * result.stage.height);
      expect(result.tip.y, `${width}px`).toBeLessThan(result.stage.top + 0.4 * result.stage.height);
    }
  });
}
