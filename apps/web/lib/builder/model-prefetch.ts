// Which flower models the page would like loaded ahead of time (M6.5): flower cards report the
// flowers that scroll into view, the 3D scene (a lazily loaded chunk) fetches their models when the
// browser is idle (scene/models/FlowerModelPrefetch). Models of flowers already in the bouquet load
// with the bouquet itself; nothing loads every model when the page opens.
//
// Plain module state with one listener: cards may report before the scene's chunk has arrived, so
// the keys wait here and the scene gets them all when it subscribes.

type Listener = (modelKey: string) => void;

const wanted = new Set<string>();
let listener: Listener | null = null;

/** Ask for a flower's model (repeat calls are ignored). */
export function wantFlowerModel(modelKey: string): void {
  if (wanted.has(modelKey)) return;
  wanted.add(modelKey);
  listener?.(modelKey);
}

/**
 * Receive every model asked for so far, then each new one. One subscriber at a time (the mounted
 * scene); returns the unsubscribe function.
 */
export function onWantedFlowerModel(fn: Listener): () => void {
  listener = fn;
  for (const key of wanted) fn(key);
  return () => {
    if (listener === fn) listener = null;
  };
}

/** Tests only: forget what was asked for. */
export function resetWantedFlowerModels(): void {
  wanted.clear();
  listener = null;
}
