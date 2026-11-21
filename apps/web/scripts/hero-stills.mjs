// Still pictures of the home page hero bouquets (`pnpm hero:stills`), written to
// public/hero/<key>.webp and committed: the page shows them until the 3D scene is up, so each one
// must be redrawn whenever the scene or a hero bouquet changes (lib/hero/bouquets.ts).
//
// Uses the running web dev server (HERO_URL, default http://localhost:3000); the api is not needed.
// For each bouquet it opens the home page with that bouquet chosen, moves the mouse (the scene
// loads after the first interaction), waits for the scene and reads
// the front view (the one the scene opens with) through the development-only
// window.__bbHeroCapture hook (components/builder/scene/HeroScene.tsx). Reduced motion is on, so
// nothing turns while it waits.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const webDir = fileURLToPath(new URL('..', import.meta.url));
const url = process.env.HERO_URL ?? 'http://localhost:3000';
const SIZE = Number(process.env.HERO_SIZE ?? 720);
const KEYS = ['peach-tulips', 'tulips-and-roses', 'white-garden', 'sky-blue', 'red-tulips'];

const out = join(webDir, 'public', 'hero');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const key of KEYS) {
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
    await page.locator('[data-hero-scene="ready"]').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(500);
    const dataUrl = await page.evaluate((px) => window.__bbHeroCapture(px), SIZE);
    const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    writeFileSync(join(out, `${key}.webp`), bytes);
    console.log(`${key}.webp ${(bytes.length / 1024).toFixed(1)} KB`);
    await context.close();
  }
} finally {
  await browser.close();
}
