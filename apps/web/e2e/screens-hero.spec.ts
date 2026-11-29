import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';

// Desktop hero review pack (#11): the hero at 1024 / 1280 / 1440 / 1920 as a still (before the
// first interaction) and as the live 3D scene, the curly arrow drawing itself frame by frame (and
// as a video), and the phone hero, which must not change.
//   SCREENS=1 pnpm --filter web e2e screens-hero --project=desktop
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'hero');
const HERO = 'tulips-and-roses';

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');
test.describe.configure({ mode: 'serial' });

const SIZES = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

test('desktop hero: still and 3D scene', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  test.setTimeout(300_000);
  mkdirSync(root, { recursive: true });
  for (const size of SIZES) {
    const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
    await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
    const page = await context.newPage();
    await page.goto('/th', { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(root, `${size.width}-still.png`) });
    // The scene loads after the first interaction (M4.3).
    await page.mouse.move(5, 5);
    await page.mouse.move(15, 15);
    await expect(page.locator('[data-hero-scene="ready"]')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(root, `${size.width}-3d.png`) });
    await context.close();
  }
});

test('desktop hero: the arrow drawing itself', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  test.setTimeout(120_000);
  const frames = join(root, 'arrow');
  mkdirSync(frames, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: join(frames, 'raw'), size: { width: 1440, height: 900 } },
  });
  await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
  const page = await context.newPage();
  await page.goto('/th', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  const arrow = page.locator('[data-hero-arrow]');
  await expect(arrow).toBeAttached();
  const continueButton = page.getByRole('link', { name: 'จัดต่อจากช่อนี้' });
  // Hover draws it again from the start: frames from that moment.
  await continueButton.hover();
  const started = Date.now();
  for (const at of [0, 200, 400, 700, 1000, 1300, 1600, 1900, 2300, 3200]) {
    await page.waitForTimeout(Math.max(0, at - (Date.now() - started)));
    await page.screenshot({
      path: join(frames, `frame-${String(at).padStart(4, '0')}ms.png`),
      clip: { x: 0, y: 0, width: 1440, height: 900 },
    });
  }
  await page.waitForTimeout(3000); // a nudge or two of the tip, for the video
  const video = page.video();
  await context.close();
  if (video) {
    await video.saveAs(join(frames, 'arrow.webm'));
    await video.delete();
  }
});

test('desktop hero: reduced motion shows the arrow still', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto('/th', { waitUntil: 'networkidle' });
  const line = page.locator('[data-hero-arrow] path').first();
  await expect(line).toBeAttached();
  expect(await line.evaluate((el) => el.getAnimations().length)).toBe(0);
  await page.screenshot({ path: join(root, '1440-reduced-motion.png') });
  await context.close();
});
