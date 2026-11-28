import { DEFAULT_VARIANT, SOUND_VARIANTS, type SoundName } from '@/lib/sound/engine';
import { expect, test } from './fixtures';

// /dev/sounds (development only; `pnpm --filter web check:dev-pages` proves a production build
// answers 404). Every variant is listed with its level, measured by rendering it offline through
// the real engine output (30% → limiter → +3 dB): the variants of one sound sit within 1.5 dB of
// each other, so choosing one never changes how loud the shop is. The click stays a few dB under
// the melodic sounds (chime, celebrate), which match each other: it is heard far more often.
const NAMES = Object.keys(SOUND_VARIANTS) as SoundName[];
const SPREAD_DB = 1.5;
const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? NaN;

test.describe('sound lab (/dev/sounds, development)', () => {
  test.skip(({ isMobile }) => isMobile, 'a desktop page for the owner; one run is enough');

  test('lists every variant, marks the defaults, and their levels sit close together', async ({
    page,
  }) => {
    await page.goto('/th/dev/sounds');
    await expect(page.getByTestId('sound-lab')).toBeVisible();

    const levels: {
      name: SoundName;
      id: string;
      loudness: number;
      peak: number;
      lengthMs: number;
    }[] = [];
    for (const name of NAMES) {
      for (const variant of Object.keys(SOUND_VARIANTS[name])) {
        const row = page.getByTestId(`variant-${name}-${variant}`);
        await expect(row).toHaveAttribute('data-loudness', /.+/);
        await expect(row).toHaveAttribute(
          'data-default',
          String(DEFAULT_VARIANT[name] === variant),
        );
        levels.push({
          name,
          id: `${name}/${variant}`,
          loudness: Number(await row.getAttribute('data-loudness')),
          peak: Number(await row.getAttribute('data-peak')),
          lengthMs: Number(await row.getAttribute('data-length-ms')),
        });
      }
    }
    console.table(levels);

    // The loudest case (MAX_VOICES celebrations at once) still does not clip.
    const worst = page.getByTestId('sound-worst-case');
    await expect(worst).toHaveAttribute('data-peak', /.+/);
    const worstPeak = Number(await worst.getAttribute('data-peak'));
    console.log(`worst case peak ${worstPeak} dBFS`);
    expect(worstPeak).toBeLessThan(-1);

    const of = (name: SoundName) =>
      median(levels.filter((l) => l.name === name).map((l) => l.loudness));
    expect(Math.abs(of('celebrate') - of('chime'))).toBeLessThanOrEqual(SPREAD_DB);
    expect(of('chime') - of('pop')).toBeGreaterThanOrEqual(3);
    expect(of('chime') - of('pop')).toBeLessThanOrEqual(8);
    for (const level of levels) {
      expect(Math.abs(level.loudness - of(level.name)), level.id).toBeLessThanOrEqual(SPREAD_DB);
      // +3 dB after the limiter (M5.4 polish): the peaks rose 3 dB with everything else.
      expect(level.peak, `${level.id} keeps headroom`).toBeLessThan(-3);
      if (level.id.startsWith('pop/')) expect(level.lengthMs, level.id).toBeLessThanOrEqual(130);
      if (level.id.startsWith('celebrate/')) {
        expect(level.lengthMs, level.id).toBeGreaterThanOrEqual(600);
        expect(level.lengthMs, level.id).toBeLessThanOrEqual(1200);
      }
    }
  });

  test('"use this one" switches the variant this browser plays, and back to the default', async ({
    page,
  }) => {
    await page.goto('/th/dev/sounds');
    const glass = page.getByTestId('variant-pop-glass');
    await glass.getByRole('button', { name: 'ใช้ตัวนี้' }).click();
    await expect(glass).toHaveAttribute('data-active', 'true');
    await page.reload();
    await expect(page.getByTestId('variant-pop-glass')).toHaveAttribute('data-active', 'true');
    const fallback = page.getByTestId(`variant-pop-${DEFAULT_VARIANT.pop}`);
    await fallback.getByRole('button', { name: 'ใช้ตัวนี้' }).click();
    await expect(fallback).toHaveAttribute('data-active', 'true');
    expect(await page.evaluate(() => localStorage.getItem('bb_sound_variant'))).toBe('{}');
  });
});
