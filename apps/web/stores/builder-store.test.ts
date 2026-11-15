import { MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createBuilderStore, UNDO_LIMIT } from './builder-store';

const rose = { id: 'rose', sellableStock: 50 };
const lily = { id: 'lily', sellableStock: 0 };
const peony = { id: 'peony', sellableStock: 1 };

const catalog = {
  flowers: [{ id: 'rose' }, { id: 'lily' }, { id: 'peony' }],
  papers: [{ id: 'blush' }, { id: 'kraft' }],
  ribbons: [{ id: 'olive' }, { id: 'sky' }],
};

function makeStore() {
  let n = 0;
  return createBuilderStore({ seed: 1, createId: () => `s${++n}` });
}

describe('builder store', () => {
  let store: ReturnType<typeof makeStore>;
  beforeEach(() => {
    store = makeStore();
  });

  it('adds stems with a placement and returns the new stem', () => {
    const result = store.getState().addStem(rose);
    expect(result.ok).toBe(true);
    const { stems } = store.getState();
    expect(stems).toHaveLength(1);
    expect(stems[0]).toMatchObject({ id: 's1', flowerId: 'rose', scale: 1 });
    expect(result).toEqual({ ok: true, stem: stems[0] });
  });

  it(`refuses the ${MAX_STEMS_PER_BOUQUET + 1}th stem with bouquet_full`, () => {
    for (let i = 0; i < MAX_STEMS_PER_BOUQUET; i++)
      expect(store.getState().addStem(rose).ok).toBe(true);
    expect(store.getState().addStem(rose)).toEqual({ ok: false, reason: 'bouquet_full' });
    expect(store.getState().stems).toHaveLength(MAX_STEMS_PER_BOUQUET);
  });

  it('refuses sold-out flowers and flowers without enough stock', () => {
    expect(store.getState().addStem(lily)).toEqual({ ok: false, reason: 'sold_out' });
    expect(store.getState().addStem(peony).ok).toBe(true);
    expect(store.getState().addStem(peony)).toEqual({ ok: false, reason: 'not_enough_stock' });
  });

  it('keeps exactly one paper and one ribbon', () => {
    store.getState().setPaper('blush');
    store.getState().setPaper('kraft');
    store.getState().setRibbon('olive');
    expect(store.getState()).toMatchObject({ paperId: 'kraft', ribbonId: 'olive' });
  });

  it('removes and moves stems', () => {
    store.getState().addStem(rose);
    store.getState().addStem(rose);
    store.getState().moveStem('s1', { x: 0.01, y: 0.1, z: 0 });
    expect(store.getState().stems[0]?.position).toEqual({ x: 0.01, y: 0.1, z: 0 });
    store.getState().removeStem('s1');
    expect(store.getState().stems.map((s) => s.id)).toEqual(['s2']);
  });

  it('undoes each change in order', () => {
    store.getState().setPaper('blush');
    store.getState().addStem(rose);
    store.getState().addStem(rose);
    store.getState().removeStem('s1');
    store.getState().undo();
    expect(store.getState().stems.map((s) => s.id)).toEqual(['s1', 's2']);
    store.getState().undo();
    store.getState().undo();
    expect(store.getState().stems).toEqual([]);
    expect(store.getState().paperId).toBe('blush');
    store.getState().undo();
    expect(store.getState().paperId).toBeNull();
    store.getState().undo(); // nothing left: no-op
    expect(store.getState().history).toEqual([]);
  });

  it(`keeps at most ${UNDO_LIMIT} undo steps`, () => {
    for (let i = 0; i < UNDO_LIMIT + 10; i++) store.getState().setPaper(i % 2 ? 'blush' : 'kraft');
    expect(store.getState().history).toHaveLength(UNDO_LIMIT);
  });

  it('does not record no-op changes', () => {
    store.getState().setPaper('blush');
    store.getState().setPaper('blush');
    store.getState().removeStem('missing');
    store.getState().clearStems();
    expect(store.getState().history).toHaveLength(1);
  });

  it('clearStems empties the bouquet but keeps paper and ribbon', () => {
    store.getState().syncCatalog(catalog);
    store.getState().addStem(rose);
    store.getState().clearStems();
    expect(store.getState()).toMatchObject({ stems: [], paperId: 'blush', ribbonId: 'olive' });
    store.getState().undo();
    expect(store.getState().stems).toHaveLength(1);
  });

  it('syncCatalog picks defaults and drops stems of flowers that left the catalog', () => {
    store.getState().syncCatalog(catalog);
    expect(store.getState()).toMatchObject({ paperId: 'blush', ribbonId: 'olive' });
    expect(store.getState().history).toEqual([]);

    store.getState().setRibbon('sky');
    store.getState().addStem(rose);
    store.getState().addStem(peony);
    store
      .getState()
      .syncCatalog({ ...catalog, flowers: [{ id: 'rose' }], papers: [{ id: 'kraft' }] });
    expect(store.getState().stems.map((s) => s.flowerId)).toEqual(['rose']);
    expect(store.getState()).toMatchObject({ paperId: 'kraft', ribbonId: 'sky' });
  });

  it('syncCatalog with empty option lists leaves paper/ribbon unset', () => {
    store.getState().syncCatalog({ flowers: [], papers: [], ribbons: [] });
    expect(store.getState()).toMatchObject({ paperId: null, ribbonId: null });
  });

  it('places stems apart from each other', () => {
    store.getState().addStem(rose);
    store.getState().addStem(rose);
    const [a, b] = store.getState().stems;
    expect(a!.position).not.toEqual(b!.position);
  });
});
