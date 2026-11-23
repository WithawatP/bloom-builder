// UI state of the builder page, kept apart from the bouquet (builder-store.ts): which panel is
// open, which stem is selected in the scene, where a new stem should fly in from, and one-shot
// signals for the camera, the "bouquet is full" shake and the last rearrangement.
import { type StoreApi, type UseBoundStore, create } from 'zustand';
import type { CardDropTarget } from '@/lib/builder/card-drop';
import type { BuilderCategory } from '@/lib/builder/types';

export interface ScreenPoint {
  /** Viewport (client) coordinates in CSS pixels. */
  x: number;
  y: number;
}

export type CameraCommand = 'rotate' | 'reset';

/** What the last swap/move did, for the screen-reader announcement. */
export type ArrangeEvent =
  | { kind: 'swap'; stemId: string; otherStemId: string; nonce: number }
  | { kind: 'move'; stemId: string; nonce: number };

export interface BuilderUiState {
  category: BuilderCategory;
  selectedStemId: string | null;
  /** Where each newly added stem starts its flight (the tapped card), consumed by the scene. */
  spawnOrigins: Record<string, ScreenPoint>;
  /** Changes on every camera command so the scene can react to repeats. */
  camera: { command: CameraCommand; nonce: number } | null;
  /** Bumped when a stem could not be added because the bouquet is full. */
  shakeNonce: number;
  arrangeEvent: ArrangeEvent | null;
  /** A flower card dragged over the page (desktop, M4.3) and what is under the pointer. */
  cardDrag: { flowerId: string; target: CardDropTarget | null } | null;
  /**
   * Registered by the scene while it is mounted: what a card let go at viewport point (x, y) would
   * land on, or null outside the bouquet.
   */
  cardTargetAt: ((x: number, y: number) => CardDropTarget | null) | null;

  setCategory: (category: BuilderCategory) => void;
  selectStem: (stemId: string | null) => void;
  setSpawnOrigin: (stemId: string, point: ScreenPoint) => void;
  /** Returns and forgets the origin of a stem. */
  takeSpawnOrigin: (stemId: string) => ScreenPoint | undefined;
  sendCamera: (command: CameraCommand) => void;
  shake: () => void;
  reportArrange: (
    event: { kind: 'swap'; stemId: string; otherStemId: string } | { kind: 'move'; stemId: string },
  ) => void;
  setCardDrag: (drag: BuilderUiState['cardDrag']) => void;
  setCardTargetAt: (resolve: BuilderUiState['cardTargetAt']) => void;
}

export function createBuilderUiStore(): UseBoundStore<StoreApi<BuilderUiState>> {
  return create<BuilderUiState>()((set, get) => ({
    category: 'flowers',
    selectedStemId: null,
    spawnOrigins: {},
    camera: null,
    shakeNonce: 0,
    arrangeEvent: null,
    cardDrag: null,
    cardTargetAt: null,

    setCategory: (category) => set({ category }),
    selectStem: (selectedStemId) => set({ selectedStemId }),
    setSpawnOrigin: (stemId, point) =>
      set((state) => ({ spawnOrigins: { ...state.spawnOrigins, [stemId]: point } })),
    takeSpawnOrigin(stemId) {
      const point = get().spawnOrigins[stemId];
      if (point) {
        const { [stemId]: _taken, ...rest } = get().spawnOrigins;
        set({ spawnOrigins: rest });
      }
      return point;
    },
    sendCamera: (command) =>
      set((state) => ({ camera: { command, nonce: (state.camera?.nonce ?? 0) + 1 } })),
    shake: () => set((state) => ({ shakeNonce: state.shakeNonce + 1 })),
    reportArrange: (event) =>
      set((state) => ({
        arrangeEvent: { ...event, nonce: (state.arrangeEvent?.nonce ?? 0) + 1 },
      })),
    setCardDrag(cardDrag) {
      const now = get().cardDrag;
      const same =
        now === cardDrag ||
        (now !== null &&
          cardDrag !== null &&
          now.flowerId === cardDrag.flowerId &&
          JSON.stringify(now.target) === JSON.stringify(cardDrag.target));
      if (!same) set({ cardDrag });
    },
    setCardTargetAt: (cardTargetAt) => set({ cardTargetAt }),
  }));
}

export const useBuilderUiStore = createBuilderUiStore();
