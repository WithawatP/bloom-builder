import { MAX_STEMS_PER_BOUQUET, SLOTS } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import { resolveFlowerModel } from '@/components/builder/scene/models/registry';
import { presetToBouquet } from '@/lib/builder/presets';
import {
  HERO_BOUQUETS,
  HERO_KEYS,
  heroBouquet,
  heroStillUrl,
  heroToPreset,
  isHeroKey,
  nextHeroKey,
  randomHeroKey,
} from './bouquets';

const catalog = {
  flowers: [
    { id: 'f-tulip', slug: 'tulip', soldOut: false, sellableStock: 20 },
    { id: 'f-white', slug: 'tulip-white', soldOut: false, sellableStock: 20 },
    { id: 'f-rose', slug: 'rose-pink', soldOut: false, sellableStock: 1 },
    { id: 'f-daisy', slug: 'daisy', soldOut: false, sellableStock: 20 },
  ],
  papers: [
    { id: 'p-blush', colorHex: '#EFC2B3' },
    { id: 'p-kraft', colorHex: '#d8bf9f' },
  ],
  ribbons: [
    { id: 'r-green', colorHex: '#6fb07a' },
    { id: 'r-white', colorHex: '#f6f2ea' },
  ],
} as unknown as Parameters<typeof heroToPreset>[1];

describe('hero bouquets', () => {
  it('has five bouquets in the 2-3-1 slots, each slot once, at most the stem limit', () => {
    expect(HERO_BOUQUETS).toHaveLength(5);
    expect(new Set(HERO_KEYS).size).toBe(5);
    for (const bouquet of HERO_BOUQUETS) {
      const slots = bouquet.stems.map((s) => s.slot);
      expect(new Set(slots).size).toBe(slots.length);
      for (const slot of slots) expect(SLOTS).toContain(slot);
      expect(slots.length).toBeLessThanOrEqual(MAX_STEMS_PER_BOUQUET);
      expect(slots.length).toBeGreaterThanOrEqual(4); // a large bouquet
    }
  });

  it('draws every flower with its Blender model (M6.5)', () => {
    for (const bouquet of HERO_BOUQUETS) {
      for (const { flower } of bouquet.stems) {
        expect(resolveFlowerModel(flower).kind, flower.slug).toBe('gltf');
      }
    }
  });

  it('shuffles through all five and starts again', () => {
    const seen = [HERO_KEYS[0]!];
    for (let i = 0; i < 4; i++) seen.push(nextHeroKey(seen.at(-1)!));
    expect(new Set(seen).size).toBe(5);
    expect(nextHeroKey(seen.at(-1)!)).toBe(HERO_KEYS[0]);
  });

  it('picks any of the five at random', () => {
    expect(randomHeroKey(() => 0)).toBe(HERO_KEYS[0]);
    expect(randomHeroKey(() => 0.999999)).toBe(HERO_KEYS[4]);
    expect(randomHeroKey(() => 1)).toBe(HERO_KEYS[4]);
  });

  it('knows its keys and stills', () => {
    expect(isHeroKey('peach-tulips')).toBe(true);
    expect(isHeroKey('../x')).toBe(false);
    expect(isHeroKey(null)).toBe(false);
    expect(heroStillUrl('sky-blue')).toBe('/hero/sky-blue.webp');
  });
});

describe('heroToPreset', () => {
  it('matches flowers by slug and paper/ribbon by colour (any case)', () => {
    const preset = heroToPreset(heroBouquet('tulips-and-roses'), catalog, 'Tulips and roses');
    expect(preset.name).toBe('Tulips and roses');
    expect(preset.paperId).toBe('p-blush');
    expect(preset.ribbonId).toBe('r-white');
    expect(preset.stems).toContainEqual({ flowerId: 'f-tulip', slot: 1 });
    expect(preset.stems).toContainEqual({ flowerId: 'f-rose', slot: 0 });
  });

  it('falls back to the first paper/ribbon on sale and keeps missing flowers as skips', () => {
    const preset = heroToPreset(heroBouquet('red-tulips'), catalog, 'Red');
    expect(preset.paperId).toBe('p-blush');
    expect(preset.ribbonId).toBe('r-green');
    const loaded = presetToBouquet(preset, catalog);
    // Red roses and the peony are not in this catalog: skipped, the tulips load in their slots.
    expect(loaded.stems).toEqual([
      { flowerId: 'f-tulip', slot: 1 },
      { flowerId: 'f-tulip', slot: 2 },
      { flowerId: 'f-tulip', slot: 5 },
    ]);
    expect(loaded.skipped.map((s) => s.count)).toEqual([2, 1]);
    expect(loaded.paperReplaced).toBeNull();
  });
});
