import { expect, type Page, test } from './fixtures';

// Sound effects (M5.4): on by default, the speaker toggle in the shop headers remembers "off"
// across reloads (localStorage), and the AudioContext is only created by a press, never on load.
test.describe('sound effects', () => {
  test.beforeEach(async ({ page }) => {
    // Count AudioContexts the page creates (the engine makes one on the first sound).
    await page.addInitScript(() => {
      const w = window as Window & { __audioContexts?: number };
      w.__audioContexts = 0;
      const Original = window.AudioContext;
      if (!Original) return;
      window.AudioContext = class extends Original {
        constructor(options?: AudioContextOptions) {
          super(options);
          w.__audioContexts = (w.__audioContexts ?? 0) + 1;
        }
      };
    });
  });

  const contexts = (page: Page) =>
    page.evaluate(() => (window as Window & { __audioContexts?: number }).__audioContexts);

  test('the speaker turns sound off, and it stays off after a reload and on the builder', async ({
    page,
  }) => {
    await page.goto('/th');
    const toggle = page.getByTestId('sound-toggle');
    await expect(toggle).toHaveAccessibleName('ปิดเสียงเอฟเฟกต์');
    const box = await toggle.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    // Nothing pressed yet: no audio at all.
    expect(await contexts(page)).toBe(0);

    await toggle.click();
    await expect(toggle).toHaveAccessibleName('เปิดเสียงเอฟเฟกต์');
    expect(await page.evaluate(() => localStorage.getItem('bb_sound'))).toBe('off');

    await page.reload();
    await expect(page.getByTestId('sound-toggle')).toHaveAccessibleName('เปิดเสียงเอฟเฟกต์');
    await page.goto('/en/builder');
    await expect(page.getByTestId('sound-toggle')).toHaveAccessibleName('Turn sound effects on');
    // Sound off: pressing buttons makes no audio context.
    await page
      .getByRole('button', { name: /^(Paper|กระดาษ)/ })
      .first()
      .click();
    expect(await contexts(page)).toBe(0);
  });

  test('with sound on, the first press creates the audio context', async ({ page }) => {
    await page.goto('/en');
    expect(await contexts(page)).toBe(0);
    await page.getByTestId('sound-toggle').hover();
    expect(await contexts(page)).toBe(0); // never on hover
    await page.getByTestId('sound-toggle').click(); // off (silent)
    await page.getByTestId('sound-toggle').click(); // on: answers with a pop
    expect(await contexts(page)).toBe(1);
  });
});
