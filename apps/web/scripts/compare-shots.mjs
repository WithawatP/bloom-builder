// Pixel comparison of two folders of review-pack PNGs with the same names (before/after):
//
//   node scripts/compare-shots.mjs <before-dir> <after-dir> [--out=<diff-dir>] [--threshold=24]
//
// Prints, for each image, the share of pixels whose colour moved more than `threshold` (0–255 on
// any channel), and writes a diff PNG (changed pixels in red over a faded copy) for each one that
// differs. Rendered with Playwright, so no image library is needed.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const argv = process.argv.slice(2).filter((a) => a !== '--');
const flags = Object.fromEntries(
  argv.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')),
);
const [beforeDir, afterDir] = argv.filter((a) => !a.startsWith('--')).map((p) => resolve(p));
if (!beforeDir || !afterDir) {
  console.error('usage: compare-shots <before-dir> <after-dir> [--out=dir] [--threshold=24]');
  process.exit(1);
}
const outDir = resolve(flags.out ?? join(afterDir, '..', 'diff'));
const threshold = Number(flags.threshold ?? 24);
mkdirSync(outDir, { recursive: true });

const names = readdirSync(beforeDir).filter((n) => n.endsWith('.png'));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<canvas id="c"></canvas>');

const rows = [];
for (const name of names) {
  const afterFile = join(afterDir, name);
  if (!existsSync(afterFile)) {
    rows.push({ name, result: 'missing in after' });
    continue;
  }
  const a = `data:image/png;base64,${readFileSync(join(beforeDir, name)).toString('base64')}`;
  const b = `data:image/png;base64,${readFileSync(afterFile).toString('base64')}`;
  const res = await page.evaluate(
    async ({ a, b, threshold }) => {
      const load = (src) =>
        new Promise((ok, fail) => {
          const img = new Image();
          img.onload = () => ok(img);
          img.onerror = fail;
          img.src = src;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = Math.max(ia.width, ib.width);
      const h = Math.max(ia.height, ib.height);
      const pixels = (img) => {
        const c = new OffscreenCanvas(w, h);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ff00ff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, w, h).data;
      };
      const pa = pixels(ia);
      const pb = pixels(ib);
      const out = new ImageData(w, h);
      let changed = 0;
      let minY = h;
      let maxY = -1;
      for (let i = 0; i < pa.length; i += 4) {
        const d = Math.max(
          Math.abs(pa[i] - pb[i]),
          Math.abs(pa[i + 1] - pb[i + 1]),
          Math.abs(pa[i + 2] - pb[i + 2]),
        );
        if (d > threshold) {
          changed++;
          const y = Math.floor(i / 4 / w);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
          out.data.set([255, 0, 0, 255], i);
        } else {
          const g = 200 + (pb[i] + pb[i + 1] + pb[i + 2]) / 3 / 5;
          out.data.set([g, g, g, 255], i);
        }
      }
      let diff = null;
      if (changed) {
        const c = new OffscreenCanvas(w, h);
        c.getContext('2d').putImageData(out, 0, 0);
        const blob = await c.convertToBlob({ type: 'image/png' });
        const buf = new Uint8Array(await blob.arrayBuffer());
        let s = '';
        for (let i = 0; i < buf.length; i += 0x8000)
          s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        diff = btoa(s);
      }
      return {
        size:
          `${ia.width}×${ia.height}` +
          (ia.height !== ib.height ? ` → ${ib.width}×${ib.height}` : ''),
        changed,
        ratio: changed / (w * h),
        rows: changed ? `${minY}–${maxY}` : '',
        diff,
      };
    },
    { a, b, threshold },
  );
  if (res.diff) writeFileSync(join(outDir, name), Buffer.from(res.diff, 'base64'));
  rows.push({
    name,
    result: res.changed
      ? `${(res.ratio * 100).toFixed(3)}% (${res.changed} px, y ${res.rows}) ${res.size}`
      : `identical ${res.size}`,
  });
}
await browser.close();
for (const r of rows) console.log(`${r.name.padEnd(36)} ${r.result}`);
