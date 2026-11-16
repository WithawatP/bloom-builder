// UI state of the builder page, kept apart from the bouquet (builder-store.ts): which panel is
// open, which stem is selected in the scene, where a new stem should fly in from, and one-shot
// signals for the camera, the "bouquet is full" shake and the last rearrangement.
import { type StoreApi, type UseBoundStore, create } from 'zustand';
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
}

export function createBuilderUiStore(): UseBoundStore<StoreApi<BuilderUiState>> {
  return create<BuilderUiState>()((set, get) => ({
    category: 'flowers',
    selectedStemId: null,
    spawnOrigins: {},
    camera: null,
    shakeNonce: 0,
    arrangeEvent: null,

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
  }));
}

export const useBuilderUiStore = createBuilderUiStore();
