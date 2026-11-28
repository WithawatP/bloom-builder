// Writes every logo file from the hand-drawn mark (scripts/brand/mark.mjs) and the Lexend wordmark
// (scripts/brand/wordmark.mjs), colours from packages/shared/src/theme.ts (DESIGN.md §2 "สีโลโก้"):
//
//   public/brand/logo-mark.svg         the mark in colour
//   public/brand/logo-mark-mono.svg    ink only, facets split by see-through lines (arrangement sheet)
//   public/brand/logo-horizontal.svg   mark + "manydokk" side by side
//   public/brand/logo-stacked.svg      mark over "manydokk"
//   public/brand/logo-email.png        the horizontal logo at 2× (emails: Gmail shows no SVG)
//   app/icon.svg                       favicon (the simpler FAVICON drawing)
//   app/favicon.ico                    16 / 32 / 48 px PNGs of the favicon, for old browsers
//   app/apple-icon.png                 180 px, the mark on a cream tile with rounded corners
//   app/[locale]/opengraph-image.png   1200 × 630, the stacked logo on cream (also twitter-image.png)
//
// Run `pnpm --filter web brand:logos` after changing the mark, the wordmark or a logo colour, and
// commit the output. PNGs are drawn by Playwright's Chromium (no image library needed).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { BRAND_EMAIL_LOGO } from '../../../packages/shared/src/constants.ts';
import { logoColors, themeColors } from '../../../packages/shared/src/theme.ts';
import * as drawings from './brand/mark.mjs';
import { WORDMARK } from './brand/wordmark.mjs';

const webDir = fileURLToPath(new URL('..', import.meta.url));
const ink = themeColors.ink;
const cream = themeColors.background;

/** Round to 2 decimals and drop trailing zeros, to keep the files small. */
const n = (v) => String(Math.round(v * 100) / 100);
/** `'x,y x,y …'` (as written in mark.mjs) → [[x, y], …]. */
const parse = (facets) =>
  facets.map((f) => ({
    ...f,
    points: f.points
      .trim()
      .split(/\s+/)
      .map((p) => p.split(',').map(Number)),
  }));
const MARK = parse(drawings.MARK);
const FAVICON = parse(drawings.FAVICON);
const pts = (points) => points.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');

function bounds(facets) {
  const xs = facets.flatMap((f) => f.points.map((p) => p[0]));
  const ys = facets.flatMap((f) => f.points.map((p) => p[1]));
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}

/** The facets in colour, in drawing order; consecutive facets of one colour share a <g>. */
function colourFacets(facets) {
  let out = '';
  let open = null;
  for (const f of facets) {
    if (!(f.fill in logoColors)) throw new Error(`${f.name}: unknown logo colour ${f.fill}`);
    if (f.fill !== open) {
      if (open) out += '</g>';
      out += `<g fill="${logoColors[f.fill]}">`;
      open = f.fill;
    }
    out += `<polygon points="${pts(f.points)}"/>`;
  }
  return `${out}</g>`;
}

/**
 * Ink facets with a see-through line along every facet edge (an SVG mask), so the separating lines
 * show whatever the logo sits on. Stems get no line of their own (too thin to lose any width).
 */
function monoFacets(facets, id, box, gap = 2.4) {
  const all = facets.map((f) => `<polygon points="${pts(f.points)}"/>`).join('');
  const lines = facets
    .filter((f) => f.fill !== 'stem')
    .map((f) => `<polygon points="${pts(f.points)}"/>`)
    .join('');
  return (
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="${n(box.minX)}" y="${n(box.minY)}" width="${n(box.width)}" height="${n(box.height)}">` +
    `<rect x="${n(box.minX)}" y="${n(box.minY)}" width="${n(box.width)}" height="${n(box.height)}" fill="#fff"/>` +
    `<g fill="none" stroke="#000" stroke-width="${gap}" stroke-linejoin="round">${lines}</g></mask>` +
    `<g fill="${ink}" mask="url(#${id})">${all}</g>`
  );
}

const PAD = 4;
const markBox = bounds(MARK);
const box = {
  minX: markBox.minX - PAD,
  minY: markBox.minY - PAD,
  width: markBox.width + PAD * 2,
  height: markBox.height + PAD * 2,
};
const viewBox = (b) => `${n(b.minX)} ${n(b.minY)} ${n(b.width)} ${n(b.height)}`;
const svg = (b, body, title = WORDMARK.text) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox(b)}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`;

/** The wordmark scaled to `scale`, its box's top-left corner at x, y. */
const word = (x, y, scale) =>
  `<path fill="${ink}" transform="translate(${n(x)} ${n(y)}) scale(${n(scale * 1000) / 1000})" d="${WORDMARK.d}"/>`;

// Horizontal (after the reference): x-height ≈ 0.245 × mark height, a gap of 0.15 × mark height,
// the middle of the lower-case letters a little below the middle of the mark.
function horizontal() {
  const H = markBox.height;
  const scale = (0.245 * H) / WORDMARK.xHeight;
  const x = markBox.minX + markBox.width + 0.15 * H;
  const xMid = markBox.minY + 0.58 * H; // middle of the x-height
  const baseline = xMid + (WORDMARK.xHeight * scale) / 2;
  const y = baseline - WORDMARK.baseline * scale;
  const b = {
    minX: box.minX,
    minY: Math.min(box.minY, y - PAD),
    width: x + WORDMARK.width * scale + PAD - box.minX,
    height: 0,
  };
  b.height = Math.max(box.minY + box.height, y + WORDMARK.height * scale + PAD) - b.minY;
  return svg(b, colourFacets(MARK) + word(x, y, scale));
}

// Stacked: the word ≈ 1.7 × the mark height wide, under the mark with a gap of 0.19 × its height.
function stacked() {
  const H = markBox.height;
  const scale = (1.7 * H) / WORDMARK.width;
  const w = WORDMARK.width * scale;
  const cx = markBox.minX + markBox.width / 2;
  const x = cx - w / 2;
  const y = markBox.minY + H + 0.19 * H;
  const b = {
    minX: Math.min(box.minX, x - PAD),
    minY: box.minY,
    width: 0,
    height: y + WORDMARK.height * scale + PAD - box.minY,
  };
  b.width = Math.max(box.minX + box.width, x + w + PAD) - b.minX;
  return svg(b, colourFacets(MARK) + word(x, y, scale));
}

const favBox = (() => {
  const b = bounds(FAVICON);
  const side = Math.max(b.width, b.height) + 4;
  return {
    minX: b.minX + b.width / 2 - side / 2,
    minY: b.minY + b.height / 2 - side / 2,
    width: side,
    height: side,
  };
})();

const files = {
  'public/brand/logo-mark.svg': svg(box, colourFacets(MARK)),
  'public/brand/logo-mark-mono.svg': svg(box, monoFacets(MARK, 'm', box)),
  'public/brand/logo-horizontal.svg': horizontal(),
  'public/brand/logo-stacked.svg': stacked(),
  'app/icon.svg': svg(favBox, colourFacets(FAVICON)),
};
for (const [path, content] of Object.entries(files)) {
  const out = join(webDir, path);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, content);
  console.log(`wrote ${path} (${content.length} B)`);
}

// ── PNGs ──
const browser = await chromium.launch();
const page = await browser.newPage();

/** Screenshot of an SVG drawn into a w × h box (transparent unless `background`). */
async function png(svgText, w, h, { background, radius = 0, inset = 0 } = {}) {
  await page.setViewportSize({ width: w, height: h });
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svgText).toString('base64')}`;
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent">
<div style="width:${w}px;height:${h}px;box-sizing:border-box;padding:${inset}px;border-radius:${radius}px;background:${background ?? 'transparent'};display:flex;align-items:center;justify-content:center">
<img src="${dataUrl}" style="max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain"></div></body></html>`,
  );
  await page.waitForFunction(() => document.images[0]?.complete);
  return page.screenshot({ omitBackground: !background || radius > 0, type: 'png' });
}

function writePng(path, buffer) {
  const out = join(webDir, path);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, buffer);
  console.log(`wrote ${path} (${buffer.length} B)`);
}

// Email: the horizontal logo at 2× the size the templates show it (BRAND_EMAIL_LOGO).
writePng(
  'public/brand/logo-email.png',
  await png(
    files['public/brand/logo-horizontal.svg'],
    BRAND_EMAIL_LOGO.width * 2,
    BRAND_EMAIL_LOGO.height * 2,
  ),
);

// Apple touch icon: the mark on the cream tile, corners rounded a little less than iOS's own mask.
writePng(
  'app/apple-icon.png',
  await png(files['public/brand/logo-mark.svg'], 180, 180, {
    background: cream,
    radius: 32,
    inset: 22,
  }),
);

// favicon.ico: PNG entries (Vista+ reads PNG inside ICO).
const icoSizes = [16, 32, 48];
const icoPngs = [];
for (const s of icoSizes) icoPngs.push(await png(files['app/icon.svg'], s, s));
const header = Buffer.alloc(6 + 16 * icoSizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icoSizes.length, 4);
let offset = header.length;
icoSizes.forEach((s, i) => {
  const e = 6 + i * 16;
  header.writeUInt8(s, e);
  header.writeUInt8(s, e + 1);
  header.writeUInt8(0, e + 2);
  header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(icoPngs[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += icoPngs[i].length;
});
writePng('app/favicon.ico', Buffer.concat([header, ...icoPngs]));

// OpenGraph / Twitter: the stacked logo on the page cream, 1200 × 630.
const og = await png(files['public/brand/logo-stacked.svg'], 1200, 630, {
  background: cream,
  inset: 120,
});
writePng('app/[locale]/opengraph-image.png', og);
writePng('app/[locale]/twitter-image.png', og);

await browser.close();
