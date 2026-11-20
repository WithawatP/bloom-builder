// Side-by-side sheet of review-pack shots, for before/after and A/B comparisons:
//
//   pnpm --filter web montage -- <out.png> <label>=<image.png> <label>=<image.png> ...
//     [--crop=x,y,w,h]   the same crop (in image pixels) of every image
//     [--width=480]      width of each panel in the sheet
//
// Rendered with Playwright, so no image library is needed.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const argv = process.argv.slice(2).filter((a) => a !== '--');
const flags = Object.fromEntries(
  argv.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')),
);
const [out, ...panels] = argv.filter((a) => !a.startsWith('--'));
if (!out || panels.length === 0) {
  console.error('usage: montage <out.png> <label>=<image.png> ...');
  process.exit(1);
}
const width = Number(flags.width ?? 480);
const crop = flags.crop?.split(',').map(Number);

const items = panels.map((p) => {
  const i = p.indexOf('=');
  const [label, file] = i > 0 ? [p.slice(0, i), p.slice(i + 1)] : [p, p];
  return { label, src: `data:image/png;base64,${readFileSync(resolve(file)).toString('base64')}` };
});

const html = `<!doctype html><html><body style="margin:0;background:#fff;font:16px sans-serif">
<div id="sheet" style="display:inline-flex;gap:8px;padding:8px">
${items
  .map(
    (it) => `<figure style="margin:0;width:${width}px">
  <div style="width:${width}px;overflow:hidden;position:relative" data-crop></div>
  <figcaption style="padding:4px 0;text-align:center">${it.label}</figcaption>
  <img src="${it.src}" style="display:none">
</figure>`,
  )
  .join('')}
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html);
await page.evaluate(
  async ({ width, crop }) => {
    for (const fig of document.querySelectorAll('figure')) {
      const img = fig.querySelector('img');
      await img.decode();
      const [x, y, w, h] = crop ?? [0, 0, img.naturalWidth, img.naturalHeight];
      const scale = width / w;
      const box = fig.querySelector('[data-crop]');
      box.style.height = `${h * scale}px`;
      img.style.cssText = `display:block;position:absolute;left:${-x * scale}px;top:${-y * scale}px;width:${img.naturalWidth * scale}px`;
      box.appendChild(img);
    }
  },
  { width, crop },
);
await page.locator('#sheet').screenshot({ path: resolve(out) });
await browser.close();
console.log(`wrote ${out}`);
