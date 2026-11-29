// Where the bouquet stands in the desktop hero stills (`pnpm hero:silhouette`, run by hero:stills
// after it draws the wide set): reads public/hero/<key>.wide.webp (1800×1200, the same picture as
// the scene's first view) and writes lib/hero/silhouette.json, in still pixels:
//   - cloudRight: the right edge of the cloud, which the desktop layout puts on the content's
//     right edge (DESIGN.md §9);
//   - tip: where the curly arrow points, just left of the bouquet at the flowers and the mouth of
//     the paper (TIP_Y of the still's height).
// Every bouquet shares the paper and the cloud, so their outlines match; the script fails if one
// differs by more than a few pixels (then the arrow would need a point per bouquet).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const webDir = fileURLToPath(new URL('..', import.meta.url));
const KEYS = ['peach-tulips', 'tulips-and-roses', 'white-garden', 'sky-blue', 'red-tulips'];
/** The arrow's height on the bouquet, as a fraction of the still (the flowers / paper's mouth). */
const TIP_Y = 0.42;
/** Opaque enough to be the bouquet or the cloud, not the soft shadow under them. */
const ALPHA = 128;
const TOLERANCE_PX = 6;

const browser = await chromium.launch();
const page = await browser.newPage();
const outlines = [];
for (const key of KEYS) {
  const src = `data:image/webp;base64,${readFileSync(join(webDir, 'public', 'hero', `${key}.wide.webp`)).toString('base64')}`;
  outlines.push(
    await page.evaluate(
      async ({ src, tipY, alpha }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const g = canvas.getContext('2d');
        g.drawImage(img, 0, 0);
        const { data, width, height } = g.getImageData(0, 0, img.width, img.height);
        const row = (y) => {
          let left = -1;
          let right = -1;
          for (let x = 0; x < width; x += 1) {
            if (data[(y * width + x) * 4 + 3] > alpha) {
              if (left < 0) left = x;
              right = x;
            }
          }
          return { left, right };
        };
        // The cloud is the widest part of the lower half.
        let cloudRight = 0;
        for (let y = Math.round(height / 2); y < height; y += 1) {
          cloudRight = Math.max(cloudRight, row(y).right);
        }
        // The bouquet's left edge around the tip's height (the leftmost of a few rows).
        const y = Math.round(height * tipY);
        let left = width;
        for (let dy = -12; dy <= 12; dy += 1) {
          const l = row(y + dy).left;
          if (l >= 0) left = Math.min(left, l);
        }
        return { width, height, cloudRight, tip: { x: left, y } };
      },
      { src, tipY: TIP_Y, alpha: ALPHA },
    ),
  );
}
await browser.close();

const [first] = outlines;
for (const [i, o] of outlines.entries()) {
  if (
    Math.abs(o.cloudRight - first.cloudRight) > TOLERANCE_PX ||
    Math.abs(o.tip.x - first.tip.x) > TOLERANCE_PX
  ) {
    throw new Error(`${KEYS[i]}: its outline differs from ${KEYS[0]} (${JSON.stringify(o)})`);
  }
}
const file = join(webDir, 'lib', 'hero', 'silhouette.json');
writeFileSync(file, `${JSON.stringify(first, null, 2)}\n`);
console.log(`${file}: ${JSON.stringify(first)}`);
