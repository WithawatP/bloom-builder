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
  return createBuilderStore({ createId: () => `s${++n}` });
}

describe('builder store', () => {
  let store: ReturnType<typeof makeStore>;
  const state = () => store.getState();
  const slots = () => Object.fromEntries(state().stems.map((s) => [s.id, s.slot]));

  beforeEach(() => {
    store = makeStore();
  });

  it('adds a stem in the first slot of the fill order and returns it', () => {
    const result = state().addStem(rose);
    expect(result.ok).toBe(true);
    expect(state().stems).toEqual([{ id: 's1', flowerId: 'rose', slot: 3 }]);
    expect(result).toEqual({ ok: true, stem: state().stems[0] });
  });

  it('fills the slots in order: middle-centre, top-left, top-right, front, mid-left, mid-right', () => {
    for (let i = 0; i < MAX_STEMS_PER_BOUQUET; i++) state().addStem(rose);
    expect(state().stems.map((s) => s.slot)).toEqual([3, 0, 1, 5, 2, 4]);
  });

  it(`refuses the ${MAX_STEMS_PER_BOUQUET + 1}th stem with bouquet_full`, () => {
    for (let i = 0; i < MAX_STEMS_PER_BOUQUET; i++) expect(state().addStem(rose).ok).toBe(true);
    expect(state().addStem(rose)).toEqual({ ok: false, reason: 'bouquet_full' });
    expect(state().stems).toHaveLength(MAX_STEMS_PER_BOUQUET);
  });

  it('refuses sold-out flowers and flowers without enough stock', () => {
    expect(state().addStem(lily)).toEqual({ ok: false, reason: 'sold_out' });
    expect(state().addStem(peony).ok).toBe(true);
    expect(state().addStem(peony)).toEqual({ ok: false, reason: 'not_enough_stock' });
  });

  it('adds in a chosen free slot, or the next free one when it is taken (card drop)', () => {
    expect(state().addStem(rose, 4)).toEqual({
      ok: true,
      stem: { id: 's1', flowerId: 'rose', slot: 4 },
    });
    // Slot 4 is taken now: the fill order decides.
    expect(state().addStem(rose, 4)).toMatchObject({ ok: true, stem: { slot: 3 } });
    for (let i = 0; i < MAX_STEMS_PER_BOUQUET - 2; i++) state().addStem(rose);
    expect(state().addStem(rose, 2)).toEqual({ ok: false, reason: 'bouquet_full' });
  });

  it('replaces a stem in its slot as one undo step, within the stock', () => {
    state().addStem(rose); // s1, slot 3
    state().addStem(rose); // s2, slot 0
    const result = state().replaceStem('s1', peony);
    expect(result).toEqual({ ok: true, stem: { id: 's3', flowerId: 'peony', slot: 3 } });
    expect(state().stems).toEqual([
      { id: 's2', flowerId: 'rose', slot: 0 },
      { id: 's3', flowerId: 'peony', slot: 3 },
    ]);
    // The last peony is in the bouquet: it cannot replace another stem too.
    expect(state().replaceStem('s2', peony)).toEqual({ ok: false, reason: 'not_enough_stock' });
    expect(state().replaceStem('s2', lily)).toEqual({ ok: false, reason: 'sold_out' });
    state().undo();
    expect(state().stems).toEqual([
      { id: 's1', flowerId: 'rose', slot: 3 },
      { id: 's2', flowerId: 'rose', slot: 0 },
    ]);
  });

  it('replacing works on a full bouquet', () => {
    for (let i = 0; i < MAX_STEMS_PER_BOUQUET; i++) state().addStem(rose);
    expect(state().replaceStem('s4', peony)).toMatchObject({ ok: true, stem: { slot: 5 } });
    expect(state().stems).toHaveLength(MAX_STEMS_PER_BOUQUET);
  });

  it('a removed slot is the next one filled', () => {
    for (let i = 0; i < 5; i++) state().addStem(rose);
    state().removeStem('s2'); // slot 0
    state().addStem(rose);
    expect(slots().s6).toBe(0);
  });

  it('swaps two stems', () => {
    state().addStem(rose);
    state().addStem(peony);
    state().swapStems('s1', 's2');
    expect(slots()).toEqual({ s1: 0, s2: 3 });
    expect(state().stems.map((s) => s.flowerId)).toEqual(['rose', 'peony']);
  });

  it('moves a stem to an empty slot, or swaps when the slot is taken', () => {
    for (let i = 0; i < 4; i++) state().addStem(rose); // slots 3, 0, 1, 5
    state().moveStemToSlot('s4', 2);
    expect(slots()).toEqual({ s1: 3, s2: 0, s3: 1, s4: 2 });
    state().moveStemToSlot('s4', 0);
    expect(slots()).toEqual({ s1: 3, s2: 2, s3: 1, s4: 0 });
  });

  it('undoes a swap and a move one step at a time', () => {
    for (let i = 0; i < 4; i++) state().addStem(rose);
    const added = slots();
    state().swapStems('s1', 's4');
    state().moveStemToSlot('s2', 2);
    state().undo();
    expect(slots()).toEqual({ ...added, s1: 5, s4: 3 });
    state().undo();
    expect(slots()).toEqual(added);
  });

  it('ignores swaps and moves that change nothing', () => {
    state().addStem(rose);
    state().swapStems('s1', 's1');
    state().swapStems('s1', 'missing');
    state().moveStemToSlot('s1', 3);
    state().moveStemToSlot('missing', 0);
    expect(state().history).toHaveLength(1);
  });

  it('keeps exactly one paper and one ribbon', () => {
    state().setPaper('blush');
    state().setPaper('kraft');
    state().setRibbon('olive');
    expect(state()).toMatchObject({ paperId: 'kraft', ribbonId: 'olive' });
  });

  it('undoes each change in order', () => {
    state().setPaper('blush');
    state().addStem(rose);
    state().addStem(rose);
    state().removeStem('s1');
    state().undo();
    expect(state().stems.map((s) => s.id)).toEqual(['s1', 's2']);
    state().undo();
    state().undo();
    expect(state().stems).toEqual([]);
    expect(state().paperId).toBe('blush');
    state().undo();
    expect(state().paperId).toBeNull();
    state().undo(); // nothing left: no-op
    expect(state().history).toEqual([]);
  });

  it(`keeps at most ${UNDO_LIMIT} undo steps`, () => {
    for (let i = 0; i < UNDO_LIMIT + 10; i++) state().setPaper(i % 2 ? 'blush' : 'kraft');
    expect(state().history).toHaveLength(UNDO_LIMIT);
  });

  it('does not record no-op changes', () => {
    state().setPaper('blush');
    state().setPaper('blush');
    state().removeStem('missing');
    state().clearStems();
    expect(state().history).toHaveLength(1);
  });

  it('clearStems empties the bouquet but keeps paper and ribbon', () => {
    state().syncCatalog(catalog);
    state().addStem(rose);
    state().clearStems();
    expect(state()).toMatchObject({ stems: [], paperId: 'blush', ribbonId: 'olive' });
    state().undo();
    expect(state().stems).toHaveLength(1);
  });

  it('syncCatalog picks defaults and drops stems of flowers that left the catalog', () => {
    state().syncCatalog(catalog);
    expect(state()).toMatchObject({ paperId: 'blush', ribbonId: 'olive' });
    expect(state().history).toEqual([]);

    state().setRibbon('sky');
    state().addStem(rose);
    state().addStem(peony);
    state().syncCatalog({ ...catalog, flowers: [{ id: 'rose' }], papers: [{ id: 'kraft' }] });
    expect(state().stems.map((s) => s.flowerId)).toEqual(['rose']);
    expect(state()).toMatchObject({ paperId: 'kraft', ribbonId: 'sky' });
  });

  it('syncCatalog with empty option lists leaves paper/ribbon unset', () => {
    state().syncCatalog({ flowers: [], papers: [], ribbons: [] });
    expect(state()).toMatchObject({ paperId: null, ribbonId: null });
  });
});
