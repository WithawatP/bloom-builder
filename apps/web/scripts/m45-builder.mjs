// M4.5: builder on phones — bottom panel spacing and the compact camera tilt.
//   node scripts/m45-builder.mjs <tag> [baseUrl] [apiUrl]
// Per phone size: the empty builder (panel heights), then 4 stems at the default view, the
// lowest-looking-down view (drag down to the limit), the lowest view (drag up to the limit) and
// after the reset button. Screenshots + builder.json to docs/review/<branch>/m4.5/<tag>/.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const tag = process.argv[2] ?? 'after';
const base = process.argv[3] ?? 'http://localhost:3100';
const apiUrl = process.argv[4] ?? base.replace(/:\d+$/, ':4100');
const repo = join(import.meta.dirname, '..', '..', '..');
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: repo }).toString().trim();
const out = join(repo, 'docs', 'review', branch, 'm4.5', tag);
mkdirSync(out, { recursive: true });

function measure() {
  const main = document.getElementById('builder-main');
  const stage = main.querySelector('section').getBoundingClientRect();
  const r = (el) => el?.getBoundingClientRect();
  const lastTile = [...main.querySelectorAll('[aria-label^="Add "], [aria-label^="เพิ่ม"]')]
    .filter((el) => el.checkVisibility())
    .map((el) => el.getBoundingClientRect())[0];
  const capsule = r(
    main.querySelector('[aria-describedby="builder-total-note"]')?.previousElementSibling,
  );
  const cart = r(main.querySelector('[aria-describedby="builder-total-note"]'));
  const note = document.getElementById('builder-total-note');
  const noteVisible = note && getComputedStyle(note).position !== 'absolute';
  const cam = window.__bbDebug?.camera?.();
  return {
    viewport: `${innerWidth}×${innerHeight}`,
    header: Math.round(stage.top),
    scene: Math.round(stage.height),
    panel: Math.round(innerHeight - stage.bottom),
    panelTopToTile: lastTile ? Math.round(lastTile.top - stage.bottom) : null,
    tileToCart: lastTile && cart ? Math.round(cart.top - lastTile.bottom) : null,
    tileToCapsule: lastTile && capsule ? Math.round(capsule.top - lastTile.bottom) : null,
    belowBar:
      note && noteVisible
        ? Math.round(innerHeight - note.getBoundingClientRect().bottom)
        : cart
          ? Math.round(innerHeight - cart.bottom)
          : null,
    note: noteVisible ? note.textContent : null,
    camera: cam ?? null,
  };
}

const email = 'presets-screens-m44@example.com';
const password = 'm44-screens-password';
await fetch(`${apiUrl}/auth/register`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password, name: 'Review', locale: 'th' }),
}).catch(() => undefined);

const browser = await chromium.launch();
const results = [];
for (const size of [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
]) {
  const name = `mobile-${size.width}x${size.height}`;
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(`${base}/th/login?next=/builder`);
  await page.evaluate(() => sessionStorage.removeItem('bb_bouquet'));
  await page.locator('input[type=email]').waitFor({ timeout: 60_000 });
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL((url) => url.pathname.endsWith('/builder'), { timeout: 60_000 });
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.locator('#builder-main canvas').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  const shot = async (state) => {
    await page.waitForTimeout(1200);
    results.push({ size: name, state, ...(await page.evaluate(measure)) });
    await page.screenshot({ path: join(out, `${name}-${state}.png`) });
  };
  await shot('empty');
  const add = page.locator('#builder-main button:not([disabled])[aria-label^="เพิ่ม"]');
  for (let i = 0; i < 4; i++) {
    await add.nth(i % 3).click();
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(1500);
  await shot('stems-default');
  // Drag on an empty part of the scene (left of the bouquet, below the counter).
  const box = await page.locator('#builder-main canvas').boundingBox();
  const drag = async (dy) => {
    const x = box.x + box.width * 0.22;
    const y = box.y + box.height * (dy > 0 ? 0.2 : 0.85);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(x, y + (dy * i) / 12);
    await page.mouse.up();
  };
  await drag(box.height * 0.6);
  await drag(box.height * 0.6);
  await shot('stems-top');
  await drag(-box.height * 0.6);
  await drag(-box.height * 0.6);
  await shot('stems-low');
  await drag(box.height * 0.3);
  await page.locator('#builder-main button[aria-label="รีเซ็ตมุมมอง"]').click();
  await page.waitForTimeout(800);
  await shot('stems-reset');
  await context.close();
}
await browser.close();
writeFileSync(join(out, 'builder.json'), `${JSON.stringify(results, null, 2)}\n`);
console.table(
  results.map(
    ({
      size,
      state,
      header,
      scene,
      panel,
      panelTopToTile,
      tileToCapsule,
      belowBar,
      note,
      camera,
    }) => ({
      size,
      state,
      'h:s:p': `${header}:${scene}:${panel}`,
      panelTopToTile,
      tileToCapsule,
      belowBar,
      note,
      camera: camera ? `${camera.polarDeg}° / ${camera.azimuthDeg}°` : '',
    }),
  ),
);
