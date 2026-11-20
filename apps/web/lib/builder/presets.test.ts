import type { CatalogFlower, CatalogOption } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import { createBuilderStore } from '@/stores/builder-store';
import { nextPresetName, presetToBouquet } from './presets';

const id = (n: number) => n.toString(16).padStart(24, '0');
const flower = (n: number, stock: number): CatalogFlower => ({
  id: id(n),
  slug: `f${n}`,
  name: { th: `ดอก${n}`, en: `Flower ${n}` },
  description: { th: '', en: '' },
  pricePerStemSatang: 3000,
  colorHex: '#f0b58f',
  modelKey: 'tulip',
  thumbnailUrl: null,
  sellableStock: stock,
  soldOut: stock === 0,
});
const option = (n: number): CatalogOption => ({
  id: id(n),
  name: { th: `ตัวเลือก${n}`, en: `Option ${n}` },
  colorHex: '#ffffff',
  priceSatang: 2500,
});
const catalog = {
  flowers: [flower(1, 20), flower(2, 0), flower(3, 1)],
  papers: [option(10), option(11)],
  ribbons: [option(20), option(21)],
};

describe('presetToBouquet', () => {
  it('loads every stem in its slot with its paper and ribbon when all is on sale', () => {
    const loaded = presetToBouquet(
      {
        stems: [
          { flowerId: id(1), slot: 3 },
          { flowerId: id(1), slot: 0 },
        ],
        paperId: id(11),
        ribbonId: id(21),
      },
      catalog,
    );
    expect(loaded).toEqual({
      stems: [
        { flowerId: id(1), slot: 0 },
        { flowerId: id(1), slot: 3 },
      ],
      paperId: id(11),
      ribbonId: id(21),
      skipped: [],
      paperReplaced: null,
      ribbonReplaced: null,
    });
  });

  it('skips sold-out, short and vanished flowers and says which', () => {
    const gone = id(99);
    const loaded = presetToBouquet(
      {
        stems: [
          { flowerId: id(1), slot: 3 },
          { flowerId: id(2), slot: 0 }, // sold out
          { flowerId: id(3), slot: 1 }, // one left…
          { flowerId: id(3), slot: 5 }, // …so the second is skipped
          { flowerId: gone, slot: 2 },
        ],
        paperId: id(10),
        ribbonId: id(20),
      },
      catalog,
      new Map([[gone, { th: 'ลิลลี่', en: 'Lily' }]]),
    );
    expect(loaded.stems).toEqual([
      { flowerId: id(3), slot: 1 },
      { flowerId: id(1), slot: 3 },
    ]);
    expect(loaded.skipped).toEqual([
      { flowerId: id(2), name: catalog.flowers[1]!.name, count: 1 },
      { flowerId: gone, name: { th: 'ลิลลี่', en: 'Lily' }, count: 1 },
      { flowerId: id(3), name: catalog.flowers[2]!.name, count: 1 },
    ]);
  });

  it('falls back to the default paper/ribbon for a discontinued one, and reports it', () => {
    const olive = id(77);
    const loaded = presetToBouquet(
      { stems: [{ flowerId: id(1), slot: 3 }], paperId: id(11), ribbonId: olive },
      catalog,
      new Map([[olive, { th: 'โอลีฟ', en: 'Olive' }]]),
    );
    expect(loaded.paperId).toBe(id(11));
    expect(loaded.paperReplaced).toBeNull();
    expect(loaded.ribbonId).toBe(id(20));
    expect(loaded.ribbonReplaced).toEqual({
      from: { th: 'โอลีฟ', en: 'Olive' },
      to: catalog.ribbons[0],
    });
  });

  it('names a new preset with the first free number', () => {
    const name = (n: number) => `ช่อของฉัน ${n}`;
    expect(nextPresetName([], name)).toBe('ช่อของฉัน 1');
    expect(nextPresetName(['ช่อของฉัน 1', 'วันเกิด', 'ช่อของฉัน 3'], name)).toBe('ช่อของฉัน 2');
  });
});

describe('builder store loadBouquet', () => {
  it('replaces the bouquet in one undo step', () => {
    let n = 0;
    const store = createBuilderStore({ createId: () => `s${++n}` });
    store.getState().syncCatalog(catalog);
    store.getState().addStem(catalog.flowers[0]!);
    const before = store.getState();
    store.getState().loadBouquet({
      stems: [
        { flowerId: id(3), slot: 1 },
        { flowerId: id(1), slot: 5 },
      ],
      paperId: id(11),
      ribbonId: id(21),
    });
    expect(store.getState()).toMatchObject({
      stems: [
        { id: 's2', flowerId: id(3), slot: 1 },
        { id: 's3', flowerId: id(1), slot: 5 },
      ],
      paperId: id(11),
      ribbonId: id(21),
    });
    store.getState().undo();
    expect(store.getState().stems).toEqual(before.stems);
    expect(store.getState().paperId).toBe(before.paperId);
  });
});
