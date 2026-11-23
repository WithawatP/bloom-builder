// M4.4 item 4: builder on phones — heights of header (top bar + category tabs) : 3D scene :
// bottom panel (cards + total bar), aiming for about 1 : 3 : 1.
//   node scripts/m44-builder-ratio.mjs <tag> [baseUrl]
// Screenshots + builder-ratio.json to docs/review/<branch>/m4.4/<tag>/ (gitignored).
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const tag = process.argv[2] ?? 'after';
const base = process.argv[3] ?? 'http://localhost:3000';
const repo = join(import.meta.dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const out = join(repo, 'docs', 'review', branch, 'm4.4', tag);
mkdirSync(out, { recursive: true });

function measure() {
  const rect = (el) => (el ? el.getBoundingClientRect() : null);
  const main = document.getElementById('builder-main');
  const stage = rect(main?.querySelector('section'));
  const vh = innerHeight;
  const headerH = Math.round(stage.top);
  const stageH = Math.round(stage.height);
  const panelH = Math.round(vh - stage.bottom);
  const bouquet = window.__bbBouquetTargets?.();
  const overlays = [...main.querySelectorAll('section button, section [data-stem-counter]')]
    .filter((el) => el.checkVisibility())
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        label: el.getAttribute('aria-label') ?? el.textContent.trim(),
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
      };
    });
  const tiles = [...main.querySelectorAll('[aria-label^="Add "], [aria-label^="เพิ่ม"]')]
    .filter((el) => el.checkVisibility())
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.right > 0 && r.left < innerWidth);
  const smallestTap = [...document.querySelectorAll('button, a[href], [role=tab]')]
    .filter((el) => el.checkVisibility() && !el.closest('.sr-only'))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        label: el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 30),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    })
    .filter((x) => x.w > 0 && (x.w < 44 || x.h < 44));
  const unit = (headerH + panelH) / 2;
  return {
    viewport: `${innerWidth}×${vh}`,
    header: headerH,
    scene: stageH,
    panel: panelH,
    ratio: `1 : ${(stageH / headerH).toFixed(2)} : ${(panelH / headerH).toFixed(2)}`,
    ratioByUnit: `${(headerH / unit).toFixed(2)} : ${(stageH / unit).toFixed(2)} : ${(panelH / unit).toFixed(2)}`,
    tile: tiles[0] ? `${Math.round(tiles[0].width)}×${Math.round(tiles[0].height)}` : '',
    tilesVisible: tiles.length,
    bouquetSlots: bouquet?.slots?.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y) })) ?? [],
    overlays,
    smallTapTargets: smallestTap,
  };
}

// One review account in the dev database (matches `pnpm --filter api cleanup:e2e`).
const email = 'presets-screens-m44@example.com';
const password = 'm44-screens-password';
const apiUrl = process.env.API_URL ?? base.replace(/:\d+$/, ':4000');
await fetch(`${apiUrl}/auth/register`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password, name: 'Review', locale: 'th' }),
}).catch(() => undefined);

/** Signs in on the locale's login page (a fresh sign-in per locale; no reliance on refresh). */
async function signIn(page, locale) {
  await page.goto(`${base}/${locale}/login?next=/builder`);
  await page.evaluate(() => sessionStorage.removeItem('bb_bouquet'));
  const emailBox = page.locator('input[type=email]');
  await emailBox.waitFor({ timeout: 60_000 });
  await emailBox.fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL((url) => url.pathname.endsWith('/builder'), { timeout: 60_000 });
}

const browser = await chromium.launch();
const results = [];
for (const size of [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
]) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  for (const locale of ['th', 'en']) {
    await signIn(page, locale);
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.locator('#builder-main section').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2500);
    const name = `mobile-${size.width}x${size.height}`;
    const empty = await page.evaluate(measure);
    results.push({ size: name, locale, state: 'empty', ...empty });
    await page.screenshot({ path: join(out, `${name}-4-builder-${locale}-empty.png`) });
    const add = page.locator(
      '#builder-main button:not([disabled])[aria-label^="Add "], #builder-main button:not([disabled])[aria-label^="เพิ่ม"]',
    );
    for (let i = 0; i < 6; i++) {
      await add.nth(i % 3).click();
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(2200);
    const full = await page.evaluate(measure);
    results.push({ size: name, locale, state: '6 stems', ...full });
    await page.screenshot({ path: join(out, `${name}-4-builder-${locale}-full.png`) });
  }
  await context.close();
}
await browser.close();
writeFileSync(join(out, 'builder-ratio.json'), `${JSON.stringify(results, null, 2)}\n`);
console.table(
  results.map(({ size, locale, state, header, scene, panel, ratio, tile, tilesVisible }) => ({
    size,
    locale,
    state,
    header,
    scene,
    panel,
    ratio,
    tile,
    tilesVisible,
  })),
);
for (const r of results)
  if (r.smallTapTargets.length)
    console.log(r.size, r.locale, r.state, 'tap < 44:', JSON.stringify(r.smallTapTargets));
