import { CELEBRATION_LAYER_ID } from '@/lib/motion/petals';

/**
 * Where petal bursts fall (M5.4): one fixed, pointer-transparent layer in the locale layout, which
 * stays mounted while pages change, so petals started by a button keep falling over the next
 * page. Empty until a burst; each burst removes itself when it ends.
 */
export function CelebrationLayer() {
  return (
    <div
      id={CELEBRATION_LAYER_ID}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-60 overflow-hidden"
      style={{ contain: 'strict' }}
    />
  );
}
