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
