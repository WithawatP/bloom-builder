// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BRAND_EMAIL_LOGO, BRAND_NAME, logoColors, themeColors } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';

// The logo files written by scripts/brand-logos.mjs (DESIGN.md §2 "สีโลโก้").
const file = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const text = (path: string) => readFileSync(file(path), 'utf8');

/** Width × height from a PNG's IHDR chunk. */
function pngSize(path: string): [number, number] {
  const buf = readFileSync(file(path));
  expect(buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

const COLOUR_SVGS = [
  'public/brand/logo-mark.svg',
  'public/brand/logo-horizontal.svg',
  'public/brand/logo-stacked.svg',
  'app/icon.svg',
];
const allowed = new Set<string>([...Object.values(logoColors), themeColors.ink]);

describe('logo files', () => {
  it.each([...COLOUR_SVGS, 'public/brand/logo-mark-mono.svg'])(
    '%s is shapes only: no text, no font, no embedded image, named after the shop',
    (path) => {
      const svg = text(path);
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="/);
      expect(svg).not.toMatch(/<text|font-family|<image|@font-face/);
      expect(svg).toContain(`<title>${BRAND_NAME}</title>`);
    },
  );

  it.each(COLOUR_SVGS)('%s uses logo colours and ink only', (path) => {
    const fills = [...text(path).matchAll(/fill="([^"]+)"/g)].map((m) => m[1]);
    expect(fills.length).toBeGreaterThan(0);
    for (const fill of fills) expect(allowed).toContain(fill);
  });

  it('the mono mark is ink, with see-through lines (a mask) between the facets', () => {
    const svg = text('public/brand/logo-mark-mono.svg');
    expect(svg).toContain(`fill="${themeColors.ink}"`);
    expect(svg).toMatch(/<mask id="m"/);
    for (const hex of Object.values(logoColors)) expect(svg).not.toContain(hex);
  });

  it('the favicon files stay under 6 KB', () => {
    expect(readFileSync(file('app/icon.svg')).length).toBeLessThan(6 * 1024);
    expect(readFileSync(file('app/favicon.ico')).length).toBeLessThan(6 * 1024);
  });

  it('PNGs have the sizes their users expect', () => {
    expect(pngSize('app/apple-icon.png')).toEqual([180, 180]);
    expect(pngSize('app/[locale]/opengraph-image.png')).toEqual([1200, 630]);
    expect(pngSize('app/[locale]/twitter-image.png')).toEqual([1200, 630]);
    expect(pngSize(`public${BRAND_EMAIL_LOGO.path}`)).toEqual([
      BRAND_EMAIL_LOGO.width * 2,
      BRAND_EMAIL_LOGO.height * 2,
    ]);
  });
});
