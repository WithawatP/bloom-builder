import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';

// Desktop hero review pack (#11): the hero at 1024 / 1280 / 1440 / 1920 as a still (before the
// first interaction) and as the live 3D scene, the curly arrow drawing itself in five frames (and
// as a video), reduced motion, and the arrow laid over the green line of the reference sketch
// (docs/design/refs/hero-arrow-sketch-2.png, round 3): where it was drawn, and moved and scaled onto the new
// arrow's start and tip to compare the shape.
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
  for (const at of [0, 150, 350, 700, 2600]) {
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

test('desktop hero: the arrow over the sketch', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  // The sketch is a 1920x960 screenshot of the page.
  const context = await browser.newContext({
    viewport: { width: 1920, height: 960 },
    reducedMotion: 'reduce',
  });
  await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
  const page = await context.newPage();
  await page.goto('/th', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('[data-hero-arrow]')).toBeVisible();
  await page.waitForTimeout(300);
  const ends = await page.evaluate(() => {
    const path = document.querySelector<SVGPathElement>('[data-hero-arrow] path')!;
    const matrix = path.getScreenCTM()!;
    const at = (l: number) => {
      const { x, y } = path.getPointAtLength(l).matrixTransform(matrix);
      return { x, y };
    };
    return { start: at(0), tip: at(path.getTotalLength()) };
  });
  const shot = (await page.screenshot()).toString('base64');
  const sketch = readFileSync(
    join(repo, 'docs', 'design', 'refs', 'hero-arrow-sketch-2.png'),
  ).toString('base64');
  const overlays = await page.evaluate(
    async ({ shot, sketch, ends }) => {
      const load = async (b64: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        return img;
      };
      const [page, ref] = await Promise.all([load(shot), load(sketch)]);
      const read = document.createElement('canvas');
      read.width = ref.width;
      read.height = ref.height;
      const g = read.getContext('2d')!;
      g.drawImage(ref, 0, 0);
      const data = g.getImageData(0, 0, ref.width, ref.height).data;
      // The green line: green well above red and blue.
      const green: { x: number; y: number }[] = [];
      for (let y = 0; y < ref.height; y += 1) {
        for (let x = 0; x < ref.width; x += 1) {
          const i = (y * ref.width + x) * 4;
          if (
            data[i + 1]! > 150 &&
            data[i + 1]! - data[i]! > 60 &&
            data[i + 1]! - data[i + 2]! > 60
          ) {
            green.push({ x, y });
          }
        }
      }
      const first = green.reduce((a, b) => (b.x < a.x ? b : a));
      const last = green.reduce((a, b) => (b.x > a.x ? b : a));
      const draw = (move: (p: { x: number; y: number }) => { x: number; y: number }) => {
        const canvas = document.createElement('canvas');
        canvas.width = page.width;
        canvas.height = page.height;
        const c = canvas.getContext('2d')!;
        c.drawImage(page, 0, 0);
        c.fillStyle = 'rgba(40, 200, 40, 0.75)';
        for (const p of green) {
          const q = move(p);
          c.fillRect(q.x - 1, q.y - 1, 2, 2);
        }
        return canvas.toDataURL('image/png');
      };
      const sx = (ends.tip.x - ends.start.x) / (last.x - first.x);
      const sy = (ends.tip.y - ends.start.y) / (last.y - first.y);
      return {
        asDrawn: draw((p) => p),
        fitted: draw((p) => ({
          x: ends.start.x + (p.x - first.x) * sx,
          y: ends.start.y + (p.y - first.y) * sy,
        })),
      };
    },
    { shot, sketch, ends },
  );
  for (const [name, url] of Object.entries(overlays)) {
    writeFileSync(
      join(root, `sketch-overlay-${name === 'asDrawn' ? 'as-drawn' : 'fitted'}.png`),
      Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'),
    );
  }
  await context.close();
});
