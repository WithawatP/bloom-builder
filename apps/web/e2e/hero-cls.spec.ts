import { signUp } from './accounts';
import { expect, type Page, test } from './fixtures';

// #7: nothing on the home page shifts while it loads, on any screen size. The hero still's box is
// sized by the first layout (width/height + a square stage) and stays put when the fonts arrive
// late; the header's account slot reserves the width of the button that will fill it. Layout
// shifts are read with a PerformanceObserver.
const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

interface Shift {
  value: number;
  sources: string[];
}

const observed = new WeakSet<Page>();

async function shiftsWhileLoading(page: Page, url: string): Promise<Shift[]> {
  if (!observed.has(page)) {
    observed.add(page);
    await page.addInitScript(() => {
      // The dev server's build indicator (a shadow-DOM portal) animates while it compiles: not
      // part of the page.
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = 'nextjs-portal{display:none!important}';
        document.head.append(style);
      });
      const w = window as Window & { __shifts?: Shift[] };
      w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: { node?: Node | null }[];
        })[]) {
          if (entry.hadRecentInput) continue;
          w.__shifts!.push({
            value: entry.value,
            sources: (entry.sources ?? []).map((s) => {
              const el = s.node as Element | null;
              if (!el || !('tagName' in el)) return String(s.node?.nodeName ?? '?');
              return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${String(el.className).slice(0, 60)}`;
            }),
          });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
  }
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  return page.evaluate(() => (window as Window & { __shifts?: Shift[] }).__shifts ?? []);
}

/** The hero still's box once the HTML is laid out, and again after the fonts and the session. */
async function heroBoxes(page: Page, url: string) {
  await page.route(/\.(woff2?|ttf)(\?.*)?$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await page.goto(url, { waitUntil: 'commit' });
  const still = page.locator('#hero-still');
  await still.waitFor({ state: 'attached' });
  // Styled (the stylesheet is in), fonts possibly not yet: the first layout a visitor sees.
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById('hero-still')!).position === 'absolute',
  );
  const early = await still.boundingBox();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const late = await still.boundingBox();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  return { early, late };
}

for (const vp of VIEWPORTS) {
  test(`home: no layout shift and a fixed hero box at ${vp.width}×${vp.height}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own viewports');
    await page.setViewportSize(vp);
    for (const locale of ['th', 'en']) {
      // Fonts and code from the cache, as for a returning visitor: what is measured is the page's
      // layout, not how fast a busy dev server sends the fonts (Lighthouse covers a cold load).
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);
      const shifts = await shiftsWhileLoading(page, `/${locale}`);
      expect(shifts, `${locale}: ${JSON.stringify(shifts)}`).toEqual([]);
      // Even when the fonts arrive late, the still keeps the box it got from the first layout.
      const { early, late } = await heroBoxes(page, `/${locale}`);
      expect(late, locale).toEqual(early);
    }
  });
}

test('a visitor who signed in before: the header does not shift while the session loads', async ({
  page,
  request,
  api,
}) => {
  test.skip(test.info().project.name !== 'desktop', 'one run is enough');
  const email = `cls-${Date.now()}@example.com`;
  const password = 'cls-e2e-password';
  await signUp(request, api, { email, password, name: 'CLS E2E', locale: 'th' });
  await page.goto('/th/login');
  await page.getByLabel('อีเมล').fill(email);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  for (const vp of [VIEWPORTS[1]!, VIEWPORTS[7]!]) {
    await page.setViewportSize(vp);
    for (const url of ['/th', '/th/builder']) {
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      const shifts = await shiftsWhileLoading(page, url);
      expect(shifts, `${vp.width} ${url}: ${JSON.stringify(shifts)}`).toEqual([]);
      await expect(page.getByRole('button', { name: 'บัญชี' })).toBeVisible();
    }
  }
});

test('a guest on the builder: the sign-in button takes the reserved slot', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'one run is enough');
  for (const vp of [VIEWPORTS[1]!, VIEWPORTS[7]!]) {
    await page.setViewportSize(vp);
    await page.goto('/th/builder');
    await page.evaluate(() => document.fonts.ready);
    const shifts = await shiftsWhileLoading(page, '/th/builder');
    expect(shifts, `${vp.width}: ${JSON.stringify(shifts)}`).toEqual([]);
  }
});
