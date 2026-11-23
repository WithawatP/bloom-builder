// M4.4 item 1: does the home hero fit the first screen (no scroll) in th and en?
//   node scripts/m44-hero-fit.mjs <tag> [baseUrl]
// Screenshots + hero-fit.json to docs/review/<branch>/m4.4/<tag>/ (gitignored).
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

const sizes = [
  { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false },
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
  { name: 'mobile-375x812', width: 375, height: 812, mobile: true },
  { name: 'mobile-390x844', width: 390, height: 844, mobile: true },
];
const browser = await chromium.launch();
const results = [];
for (const size of sizes) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.mobile ? 2 : 1,
    isMobile: size.mobile,
    hasTouch: size.mobile,
  });
  const page = await context.newPage();
  for (const locale of ['th', 'en']) {
    await page.goto(`${base}/${locale}`, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const section = document.querySelector('main section') ?? document.querySelector('section');
      const rules = document.querySelector('ul[aria-label]');
      const h1 = document.querySelector('h1');
      const lines = (el) =>
        el
          ? Math.round(
              el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
            )
          : 0;
      const ellipsis = [...document.querySelectorAll('section *')].some(
        (el) => getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth,
      );
      return {
        viewport: innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
        heroBottom: Math.round(section?.getBoundingClientRect().bottom ?? 0),
        rulesBottom: Math.round(rules?.getBoundingClientRect().bottom ?? 0),
        titleLines: lines(h1),
        titlePx: h1 ? getComputedStyle(h1).fontSize : '',
        leadLines: lines(document.querySelector('h1 + p')),
        stage: Math.round(
          document.querySelector('[data-hero-scene]')?.getBoundingClientRect().height ?? 0,
        ),
        ellipsis,
      };
    });
    const fits = m.rulesBottom <= m.viewport && m.scrollHeight <= m.viewport;
    results.push({ size: size.name, locale, fits, ...m });
    await page.screenshot({ path: join(out, `${size.name}-1-hero-${locale}.png`) });
  }
  await context.close();
}
await browser.close();
writeFileSync(join(out, 'hero-fit.json'), `${JSON.stringify(results, null, 2)}\n`);
console.table(
  results.map(
    ({ size, locale, fits, viewport, rulesBottom, titleLines, leadLines, titlePx, stage }) => ({
      size,
      locale,
      fits,
      viewport,
      rulesBottom,
      titleLines,
      leadLines,
      titlePx,
      stage,
    }),
  ),
);
