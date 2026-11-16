// Arranging the bouquet (docs/SPEC.md §6 "การจัดดอก"): the same rules for the scene (tap / drag)
// and the keyboard slot picker. They touch both stores — the bouquet (slots) and the UI
// (selection) — so they live here rather than in either store.
import type { SlotIndex } from '@/lib/builder/slots';
import { type BuilderState, useBuilderStore } from './builder-store';
import { type BuilderUiState, useBuilderUiStore } from './builder-ui-store';

type Store<T> = { getState: () => T };

export type TapOutcome = 'selected' | 'deselected' | 'swapped' | 'moved' | 'none';

/** Where a dragged stem was dropped. */
export type DropTarget = { kind: 'stem'; stemId: string } | { kind: 'slot'; slot: SlotIndex };

export function createBuilderActions(bouquet: Store<BuilderState>, ui: Store<BuilderUiState>) {
  /** The selected stem, if it is still in the bouquet (undo may have removed it). */
  function selected(): string | null {
    const id = ui.getState().selectedStemId;
    return id !== null && bouquet.getState().stems.some((s) => s.id === id) ? id : null;
  }

  function swap(stemId: string, otherStemId: string) {
    bouquet.getState().swapStems(stemId, otherStemId);
    ui.getState().reportArrange({ kind: 'swap', stemId, otherStemId });
  }

  function move(stemId: string, slot: SlotIndex) {
    const occupant = bouquet.getState().stems.find((s) => s.slot === slot);
    if (occupant?.id === stemId) return;
    if (occupant) {
      swap(stemId, occupant.id);
      return;
    }
    bouquet.getState().moveStemToSlot(stemId, slot);
    ui.getState().reportArrange({ kind: 'move', stemId });
  }

  return {
    /**
     * Tap (or Enter on) a stem: select it; tap it again to deselect; with another stem selected,
     * swap the two.
     */
    tapStem(stemId: string): TapOutcome {
      const current = selected();
      if (current === null) {
        ui.getState().selectStem(stemId);
        return 'selected';
      }
      ui.getState().selectStem(null);
      if (current === stemId) return 'deselected';
      swap(current, stemId);
      return 'swapped';
    },

    /** Tap an empty slot (a decorative leaf): moves the selected stem there. */
    tapEmptySlot(slot: SlotIndex): TapOutcome {
      const current = selected();
      if (current === null) return 'none';
      ui.getState().selectStem(null);
      move(current, slot);
      return 'moved';
    },

    /** Drop a dragged stem: on a stem = swap, on an empty slot = move, elsewhere = nothing. */
    dropStem(stemId: string, target: DropTarget | null): TapOutcome {
      ui.getState().selectStem(null);
      if (!target) return 'none';
      if (target.kind === 'stem') {
        if (target.stemId === stemId) return 'none';
        swap(stemId, target.stemId);
        return 'swapped';
      }
      move(stemId, target.slot);
      return 'moved';
    },
  };
}

export type BuilderActions = ReturnType<typeof createBuilderActions>;

export const builderActions = createBuilderActions(useBuilderStore, useBuilderUiStore);
