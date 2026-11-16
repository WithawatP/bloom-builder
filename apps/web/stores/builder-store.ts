// Bouquet state (docs/SPEC.md §6): stems in fixed slots, the paper and the ribbon, plus an undo
// history. UI-only state (open tab, selection, camera) lives in builder-ui-store.ts.
// Nothing is persisted yet — saving presets and checkout come in later milestones.
import { type StoreApi, type UseBoundStore, create } from 'zustand';
import { type AddStemBlock, canAddStem } from '@/lib/builder/rules';
import { nextFreeSlot, type SlotIndex } from '@/lib/builder/slots';
import type { BouquetStem, StockedFlower } from '@/lib/builder/types';

export const UNDO_LIMIT = 30;

interface BouquetSnapshot {
  stems: BouquetStem[];
  paperId: string | null;
  ribbonId: string | null;
}

export type AddStemResult = { ok: true; stem: BouquetStem } | { ok: false; reason: AddStemBlock };

/** The parts of the catalog the store reconciles against. `CatalogResponse` satisfies it. */
export interface CatalogIds {
  flowers: readonly { id: string }[];
  papers: readonly { id: string }[];
  ribbons: readonly { id: string }[];
}

export interface BuilderState extends BouquetSnapshot {
  history: BouquetSnapshot[];
  /** Adds one stem in the first free slot (slots.ts FILL_ORDER), unless a limit blocks it. */
  addStem: (flower: StockedFlower) => AddStemResult;
  removeStem: (stemId: string) => void;
  /** Swaps the slots of two stems (one undo step). */
  swapStems: (stemId: string, otherStemId: string) => void;
  /** Moves a stem to `slot`; swaps with the stem already there, if any (one undo step). */
  moveStemToSlot: (stemId: string, slot: SlotIndex) => void;
  setPaper: (paperId: string) => void;
  setRibbon: (ribbonId: string) => void;
  undo: () => void;
  /** Empty bouquet (keeps paper and ribbon), undoable. */
  clearStems: () => void;
  /**
   * Called whenever the catalog loads: picks the first paper/ribbon if none (or a gone one) is
   * selected and drops stems of flowers that left the catalog. Not an undo step.
   */
  syncCatalog: (catalog: CatalogIds) => void;
}

export interface BuilderStoreOptions {
  createId?: () => string;
}

function defaultId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

export function createBuilderStore({
  createId = defaultId,
}: BuilderStoreOptions = {}): UseBoundStore<StoreApi<BuilderState>> {
  return create<BuilderState>()((set, get) => {
    const snapshot = (): BouquetSnapshot => {
      const { stems, paperId, ribbonId } = get();
      return { stems, paperId, ribbonId };
    };
    /** Apply a change and remember the previous bouquet for undo. */
    const commit = (next: Partial<BouquetSnapshot>) =>
      set((state) => ({
        ...next,
        history: [...state.history, snapshot()].slice(-UNDO_LIMIT),
      }));

    return {
      stems: [],
      paperId: null,
      ribbonId: null,
      history: [],

      addStem(flower) {
        const { stems } = get();
        const check = canAddStem(stems, flower);
        if (!check.ok) return check;
        const slot = nextFreeSlot(stems);
        if (slot === null) return { ok: false, reason: 'bouquet_full' };
        const stem: BouquetStem = { id: createId(), flowerId: flower.id, slot };
        commit({ stems: [...stems, stem] });
        return { ok: true, stem };
      },

      removeStem(stemId) {
        const stems = get().stems;
        if (!stems.some((s) => s.id === stemId)) return;
        commit({ stems: stems.filter((s) => s.id !== stemId) });
      },

      swapStems(stemId, otherStemId) {
        const stems = get().stems;
        const a = stems.find((s) => s.id === stemId);
        const b = stems.find((s) => s.id === otherStemId);
        if (!a || !b || a === b) return;
        commit({
          stems: stems.map((s) =>
            s === a ? { ...s, slot: b.slot } : s === b ? { ...s, slot: a.slot } : s,
          ),
        });
      },

      moveStemToSlot(stemId, slot) {
        const stems = get().stems;
        const stem = stems.find((s) => s.id === stemId);
        if (!stem || stem.slot === slot) return;
        const occupant = stems.find((s) => s.slot === slot);
        if (occupant) {
          get().swapStems(stemId, occupant.id);
          return;
        }
        commit({ stems: stems.map((s) => (s === stem ? { ...s, slot } : s)) });
      },

      setPaper(paperId) {
        if (get().paperId !== paperId) commit({ paperId });
      },

      setRibbon(ribbonId) {
        if (get().ribbonId !== ribbonId) commit({ ribbonId });
      },

      undo() {
        const { history } = get();
        const previous = history.at(-1);
        if (!previous) return;
        set({ ...previous, history: history.slice(0, -1) });
      },

      clearStems() {
        if (get().stems.length > 0) commit({ stems: [] });
      },

      syncCatalog(catalog) {
        const { stems, paperId, ribbonId } = get();
        const flowerIds = new Set(catalog.flowers.map((f) => f.id));
        const keep = (id: string | null, list: readonly { id: string }[]) =>
          id !== null && list.some((o) => o.id === id) ? id : (list[0]?.id ?? null);
        const nextStems = stems.filter((s) => flowerIds.has(s.flowerId));
        const next = {
          stems: nextStems.length === stems.length ? stems : nextStems,
          paperId: keep(paperId, catalog.papers),
          ribbonId: keep(ribbonId, catalog.ribbons),
        };
        if (next.stems !== stems || next.paperId !== paperId || next.ribbonId !== ribbonId) {
          set(next);
        }
      },
    };
  });
}

/** The app's bouquet. */
export const useBuilderStore = createBuilderStore();
