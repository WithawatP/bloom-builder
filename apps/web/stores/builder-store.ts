// Bouquet state (docs/SPEC.md §6): stems with their transforms, the paper and the ribbon, plus an
// undo history. UI-only state (open tab, selection, camera) lives in builder-ui-store.ts.
// Nothing is persisted yet — saving presets and checkout come in later milestones.
import { type StoreApi, type UseBoundStore, create } from 'zustand';
import { mulberry32, pickStemPlacement } from '@/lib/builder/placement';
import { type AddStemBlock, canAddStem } from '@/lib/builder/rules';
import type { BouquetStem, StockedFlower, Vec3 } from '@/lib/builder/types';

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
  /** Adds one stem at a random spot in the bouquet zone, unless a limit blocks it. */
  addStem: (flower: StockedFlower) => AddStemResult;
  removeStem: (stemId: string) => void;
  /** Commit a drag: one undo step per move. */
  moveStem: (stemId: string, position: Vec3) => void;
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
  /** Seed for stem placement (tests pass a fixed one). */
  seed?: number;
  createId?: () => string;
}

function defaultId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

export function createBuilderStore({
  seed = Date.now(),
  createId = defaultId,
}: BuilderStoreOptions = {}): UseBoundStore<StoreApi<BuilderState>> {
  let placements = 0;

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
        const check = canAddStem(get().stems, flower);
        if (!check.ok) return check;
        const rng = mulberry32(seed + placements++);
        const { position, rotation } = pickStemPlacement(get().stems, rng);
        const stem: BouquetStem = {
          id: createId(),
          flowerId: flower.id,
          position,
          rotation,
          scale: 1,
        };
        commit({ stems: [...get().stems, stem] });
        return { ok: true, stem };
      },

      removeStem(stemId) {
        const stems = get().stems;
        if (!stems.some((s) => s.id === stemId)) return;
        commit({ stems: stems.filter((s) => s.id !== stemId) });
      },

      moveStem(stemId, position) {
        const stems = get().stems;
        if (!stems.some((s) => s.id === stemId)) return;
        commit({ stems: stems.map((s) => (s.id === stemId ? { ...s, position } : s)) });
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
