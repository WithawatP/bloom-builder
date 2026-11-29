// Still pictures of the home page hero bouquets (`pnpm hero:stills`), written to
// public/hero/<key>.webp (720×720, phones and tablets) and public/hero/<key>.wide.webp (1800×1200,
// the desktop hero, #11) and committed: the page shows them until the 3D scene is up, so each one
// must be redrawn whenever the scene or a hero bouquet changes (lib/hero/bouquets.ts).
//
// Uses the running web dev server (HERO_URL, default http://localhost:3000); the api is not needed.
// For each bouquet it opens the home page with that bouquet chosen, moves the mouse (the scene
// loads after the first interaction), waits for the scene and reads
// the front view (the one the scene opens with) through the development-only
// window.__bbHeroCapture hook (components/builder/scene/HeroScene.tsx). Reduced motion is on, so
// nothing turns while it waits. HERO_ONLY=square or HERO_ONLY=wide draws only one of the two sets.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const webDir = fileURLToPath(new URL('..', import.meta.url));
const url = process.env.HERO_URL ?? 'http://localhost:3000';
const SIZE = Number(process.env.HERO_SIZE ?? 720);
/** Same camera distance (fitted to the height), 3:2: lib/hero/bouquets.ts HERO_WIDE_STILL. */
const WIDE = { width: 1800, height: 1200 };
const ONLY = process.env.HERO_ONLY;
const SHOTS = [
  { suffix: '', width: SIZE, height: SIZE, kind: 'square' },
  { suffix: '.wide', ...WIDE, kind: 'wide' },
].filter((shot) => !ONLY || shot.kind === ONLY);
const KEYS = ['peach-tulips', 'tulips-and-roses', 'white-garden', 'sky-blue', 'red-tulips'];

const out = join(webDir, 'public', 'hero');
mkdirSync(out, { recursive: true });
// Headless Chromium has no WebGL of its own any more: software rendering, as in scripts/shots.mjs.
// A fresh browser per bouquet: after one capture the software GL process does not draw a second
// page's scene.
const launch = () =>
  chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const key of KEYS) {
  const browser = await launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: 'reduce',
    });
    await context.addInitScript((k) => sessionStorage.setItem('bb_hero_bouquet', k), key);
    const page = await context.newPage();
    await page.goto(`${url}/th`);
    // The scene loads after the first interaction (M4.3).
    await page.mouse.move(10, 10);
    await page.mouse.move(20, 20);
    await page.locator('[data-hero-scene="ready"]').waitFor({ timeout: 120_000 });
    await page.waitForTimeout(500);
    for (const shot of SHOTS) {
      const dataUrl = await page.evaluate(
        ([w, h]) => window.__bbHeroCapture(w, h),
        [shot.width, shot.height],
      );
      const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
      writeFileSync(join(out, `${key}${shot.suffix}.webp`), bytes);
      console.log(`${key}${shot.suffix}.webp ${(bytes.length / 1024).toFixed(1)} KB`);
    }
  } finally {
    await browser.close();
  }
}

// The desktop layout and the curly arrow read where the bouquet stands from the wide stills.
if (SHOTS.some((shot) => shot.kind === 'wide')) await import('./hero-silhouette.mjs');
