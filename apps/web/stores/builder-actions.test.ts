import { beforeEach, describe, expect, it } from 'vitest';
import { createBuilderActions } from './builder-actions';
import { createBuilderStore } from './builder-store';
import { createBuilderUiStore } from './builder-ui-store';

const rose = { id: 'rose', sellableStock: 50 };

function setup(stemCount: number) {
  let n = 0;
  const bouquet = createBuilderStore({ createId: () => `s${++n}` });
  const ui = createBuilderUiStore();
  for (let i = 0; i < stemCount; i++) bouquet.getState().addStem(rose);
  return { bouquet, ui, actions: createBuilderActions(bouquet, ui) };
}

describe('builder actions (tap / drop)', () => {
  let ctx: ReturnType<typeof setup>;
  const slots = () => Object.fromEntries(ctx.bouquet.getState().stems.map((s) => [s.id, s.slot]));
  const selected = () => ctx.ui.getState().selectedStemId;

  beforeEach(() => {
    ctx = setup(4); // slots: s1 → 1, s2 → 3, s3 → 4, s4 → 5
  });

  it('tap selects, tapping the same stem again deselects', () => {
    expect(ctx.actions.tapStem('s1')).toBe('selected');
    expect(selected()).toBe('s1');
    expect(ctx.actions.tapStem('s1')).toBe('deselected');
    expect(selected()).toBeNull();
    expect(ctx.bouquet.getState().history).toHaveLength(4); // only the adds
  });

  it('tap one stem then another swaps them and clears the selection', () => {
    ctx.actions.tapStem('s1');
    expect(ctx.actions.tapStem('s4')).toBe('swapped');
    expect(slots()).toMatchObject({ s1: 5, s4: 1 });
    expect(selected()).toBeNull();
    expect(ctx.ui.getState().arrangeEvent).toMatchObject({
      kind: 'swap',
      stemId: 's1',
      otherStemId: 's4',
    });
  });

  it('undo reverses a tap swap', () => {
    const before = slots();
    ctx.actions.tapStem('s2');
    ctx.actions.tapStem('s3');
    ctx.bouquet.getState().undo();
    expect(slots()).toEqual(before);
  });

  it('tapping a leaf moves the selected stem into that empty slot', () => {
    expect(ctx.actions.tapEmptySlot(0)).toBe('none');
    ctx.actions.tapStem('s4');
    expect(ctx.actions.tapEmptySlot(0)).toBe('moved');
    expect(slots()).toMatchObject({ s4: 0 });
    expect(ctx.ui.getState().arrangeEvent).toMatchObject({ kind: 'move', stemId: 's4' });
  });

  it('a selection that undo removed does not swap', () => {
    ctx.actions.tapStem('s4');
    ctx.bouquet.getState().undo(); // removes s4
    expect(ctx.actions.tapStem('s1')).toBe('selected');
  });

  it('drop on a stem swaps, on an empty slot moves, elsewhere snaps back', () => {
    expect(ctx.actions.dropStem('s1', { kind: 'stem', stemId: 's2' })).toBe('swapped');
    expect(slots()).toMatchObject({ s1: 3, s2: 1 });
    expect(ctx.actions.dropStem('s1', { kind: 'slot', slot: 2 })).toBe('moved');
    expect(slots()).toMatchObject({ s1: 2 });
    const before = slots();
    expect(ctx.actions.dropStem('s1', null)).toBe('none');
    expect(ctx.actions.dropStem('s1', { kind: 'stem', stemId: 's1' })).toBe('none');
    expect(slots()).toEqual(before);
  });
});
