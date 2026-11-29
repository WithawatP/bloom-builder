import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Desktop hero review pack (#11, round 4), Thai and English: the hero at 1024 / 1280 / 1440 / 1920
// as a still (before the first interaction) and as the live 3D scene, the curly arrow drawing
// itself in five frames (and as a video), reduced motion, every join of the arrow's Béziers at 3×,
// and the red lines of docs/design/refs/hero-arrow-th-3.png / hero-arrow-en-3.png over the new arrow.
//   SCREENS=1 pnpm --filter web e2e screens-hero --project=desktop
const repo = join(__dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const root = join(repo, 'docs', 'review', branch, 'hero');
const HERO = 'tulips-and-roses';
const LOCALES = ['th', 'en'] as const;
const CONTINUE = { th: 'จัดต่อจากช่อนี้', en: 'Continue from this bouquet' };

test.skip(!process.env.SCREENS, 'review screenshots only (SCREENS=1)');
test.describe.configure({ mode: 'serial' });

const SIZES = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

const save = (file: string, dataUrl: string) =>
  writeFileSync(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));

/** The hero with the arrow drawn and still, fonts in, the dev overlay hidden. */
async function openHero(page: Page, locale: string) {
  await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('[data-hero-arrow]')).toBeVisible();
  await page.waitForTimeout(300);
}

test('desktop hero: still and 3D scene', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewports');
  test.setTimeout(600_000);
  mkdirSync(root, { recursive: true });
  for (const locale of LOCALES) {
    for (const size of SIZES) {
      const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
      await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
      const page = await context.newPage();
      await openHero(page, locale);
      await page.screenshot({ path: join(root, `${locale}-${size.width}-still.png`) });
      // The scene loads after the first interaction (M4.3).
      await page.mouse.move(5, 5);
      await page.mouse.move(15, 15);
      await expect(page.locator('[data-hero-scene="ready"]')).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(root, `${locale}-${size.width}-3d.png`) });
      await context.close();
    }
  }
});

for (const locale of LOCALES) {
  test(`desktop hero: the arrow drawing itself (${locale})`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own viewports');
    test.setTimeout(120_000);
    const frames = join(root, `arrow-${locale}`);
    mkdirSync(frames, { recursive: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      recordVideo: { dir: join(frames, 'raw'), size: { width: 1440, height: 900 } },
    });
    await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
    const page = await context.newPage();
    await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await expect(page.locator('[data-hero-arrow]')).toBeAttached();
    // Hover draws it again from the start: frames from that moment.
    await page.getByRole('link', { name: CONTINUE[locale] }).hover();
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
}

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

// Every join of the arrow's Béziers at 3×: the whole arrow with its joins marked (red dots), and a
// contact sheet of each join up close, unmarked, to look for any corner or kink.
for (const locale of LOCALES) {
  for (const size of [
    { width: 1920, height: 960 },
    { width: 1280, height: 800 },
  ]) {
    test(`desktop hero: the arrow's joins at 3x (${locale}, ${size.width})`, async ({
      browser,
    }, info) => {
      test.skip(info.project.name !== 'desktop', 'sets its own viewports');
      const dir = join(root, 'joins');
      mkdirSync(dir, { recursive: true });
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: 3,
        reducedMotion: 'reduce',
      });
      await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
      const page = await context.newPage();
      await openHero(page, locale);
      const shape = await page.evaluate(() => {
        const path = document.querySelector<SVGPathElement>('[data-hero-arrow] path')!;
        const m = path.getScreenCTM()!;
        const nums = (path.getAttribute('d') ?? '').match(/-?[\d.]+/g)!.map(Number);
        // M x y, then C x1 y1 x2 y2 x y: the joins are each C's end but the last.
        const joins: { x: number; y: number }[] = [];
        for (let i = 2 + 4; i + 1 < nums.length - 6; i += 6) {
          const p = new DOMPoint(nums[i]!, nums[i + 1]!).matrixTransform(m);
          joins.push({ x: p.x, y: p.y });
        }
        const box = path.getBoundingClientRect();
        return { joins, box: { x: box.x, y: box.y, w: box.width, h: box.height } };
      });
      const pad = 30;
      const clip = {
        x: Math.max(0, shape.box.x - pad),
        y: Math.max(0, shape.box.y - pad),
        width: shape.box.w + 2 * pad,
        height: shape.box.h + 2 * pad,
      };
      const shot = (await page.screenshot({ clip })).toString('base64');
      const sheets = await page.evaluate(
        async ({ shot, joins, clip }) => {
          const img = new Image();
          img.src = `data:image/png;base64,${shot}`;
          await img.decode();
          const k = img.width / clip.width;
          // The whole arrow at 3×, joins marked.
          const whole = document.createElement('canvas');
          whole.width = img.width;
          whole.height = img.height;
          const w = whole.getContext('2d')!;
          w.drawImage(img, 0, 0);
          w.fillStyle = 'rgba(220, 40, 40, 0.9)';
          for (const j of joins) {
            w.beginPath();
            w.arc((j.x - clip.x) * k, (j.y - clip.y) * k, 4, 0, Math.PI * 2);
            w.fill();
          }
          // Each join, 40 CSS px around it at 3×, unmarked, numbered.
          const tile = 40 * k;
          const cols = 6;
          const sheet = document.createElement('canvas');
          sheet.width = cols * (tile + 8) + 8;
          sheet.height = Math.ceil(joins.length / cols) * (tile + 28) + 8;
          const s = sheet.getContext('2d')!;
          s.fillStyle = '#fff';
          s.fillRect(0, 0, sheet.width, sheet.height);
          joins.forEach((j, i) => {
            const [x, y] = [8 + (i % cols) * (tile + 8), 8 + Math.floor(i / cols) * (tile + 28)];
            s.drawImage(
              img,
              (j.x - clip.x) * k - tile / 2,
              (j.y - clip.y) * k - tile / 2,
              tile,
              tile,
              x,
              y + 20,
              tile,
              tile,
            );
            s.strokeStyle = '#ccc';
            s.strokeRect(x, y + 20, tile, tile);
            s.fillStyle = '#333';
            s.font = '14px sans-serif';
            s.fillText(`join ${i + 1}`, x, y + 15);
          });
          return { whole: whole.toDataURL('image/png'), sheet: sheet.toDataURL('image/png') };
        },
        { shot, joins: shape.joins, clip },
      );
      save(join(dir, `${locale}-${size.width}-arrow-3x.png`), sheets.whole);
      save(join(dir, `${locale}-${size.width}-joins-3x.png`), sheets.sheet);
      await context.close();
    });
  }
}

// The red lines of the round-4 references (1920x960 screenshots of the page), laid over the page
// with the new arrow at the same size.
for (const locale of LOCALES) {
  test(`desktop hero: the arrow over the red line (${locale})`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own viewports');
    mkdirSync(root, { recursive: true });
    const context = await browser.newContext({
      viewport: { width: 1920, height: 960 },
      reducedMotion: 'reduce',
    });
    await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), HERO);
    const page = await context.newPage();
    await openHero(page, locale);
    const shot = (await page.screenshot()).toString('base64');
    const ref = readFileSync(
      join(repo, 'docs', 'design', 'refs', `hero-arrow-${locale}-3.png`),
    ).toString('base64');
    const overlay = await page.evaluate(
      async ({ shot, ref }) => {
        const load = async (b64: string) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          return img;
        };
        const [shotImg, refImg] = await Promise.all([load(shot), load(ref)]);
        const read = document.createElement('canvas');
        read.width = refImg.width;
        read.height = refImg.height;
        const g = read.getContext('2d')!;
        g.drawImage(refImg, 0, 0);
        const data = g.getImageData(0, 0, refImg.width, refImg.height).data;
        const canvas = document.createElement('canvas');
        canvas.width = shotImg.width;
        canvas.height = shotImg.height;
        const c = canvas.getContext('2d')!;
        c.drawImage(shotImg, 0, 0);
        c.fillStyle = 'rgba(230, 30, 30, 0.8)';
        // The red line: red well above green and blue.
        for (let y = 0; y < refImg.height; y += 1) {
          for (let x = 0; x < refImg.width; x += 1) {
            const i = (y * refImg.width + x) * 4;
            if (data[i]! > 180 && data[i]! - data[i + 1]! > 90 && data[i]! - data[i + 2]! > 90) {
              c.fillRect(x - 0.5, y - 0.5, 1.5, 1.5);
            }
          }
        }
        return canvas.toDataURL('image/png');
      },
      { shot, ref },
    );
    save(join(root, `red-overlay-${locale}.png`), overlay);
    await context.close();
  });
}
