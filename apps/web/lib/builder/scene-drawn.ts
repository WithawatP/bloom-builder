// The builder scene's first full draw (M5.3): the real cloud and wrap models on screen. Work that
// would compete with it for the network and the main thread — prefetching the models of the
// flower cards in view (scene/models/FlowerModelPrefetch) — waits for it.

export type ScenePart = 'cloud' | 'wrap';

/** performance.mark name, for measuring how long the empty builder takes to draw. */
export const SCENE_DRAWN_MARK = 'bb:scene-drawn';

const shown = new Set<ScenePart>();
let drawn = false;
const waiting = new Set<() => void>();

function markDrawn() {
  drawn = true;
  performance.mark(SCENE_DRAWN_MARK);
  for (const fn of waiting) fn();
  waiting.clear();
}

/** A real model is mounted; once both are, the scene is drawn on the frame after next. */
export function scenePartShown(part: ScenePart): void {
  if (drawn) return;
  shown.add(part);
  if (shown.size < 2) return;
  // The first frame draws the new models (frameloop "demand" renders on mount); the second
  // callback runs once that frame is on screen.
  requestAnimationFrame(() => requestAnimationFrame(markDrawn));
}

/** Runs `fn` once the scene is drawn (now if it already is); returns a cancel function. */
export function whenSceneDrawn(fn: () => void): () => void {
  if (drawn) {
    fn();
    return () => {};
  }
  waiting.add(fn);
  return () => waiting.delete(fn);
}

/** Tests only. */
export function resetSceneDrawn(): void {
  shown.clear();
  drawn = false;
  waiting.clear();
}
