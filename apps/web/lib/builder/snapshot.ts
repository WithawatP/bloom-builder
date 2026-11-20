// Bouquet snapshot for checkout (docs/SPEC.md §6 Snapshot): an 800×800 PNG of the bouquet from the
// standard front view. The 3D scene registers a capture function while it is mounted
// (SnapshotCapture in BuilderScene); without WebGL a flat 2D picture stands in, so checkout always
// has an image.
import { sceneColors, SNAPSHOT_SIZE_PX } from '@bloom-builder/shared';

/** Slot centres in a 100×100 box, the 2-3-1 layout of slots.ts (0/1 back, 2/3/4 middle, 5 front). */
const PREVIEW_AT: Record<number, readonly [number, number]> = {
  0: [39, 22],
  1: [61, 22],
  2: [28, 37],
  3: [50, 37],
  4: [72, 37],
  5: [50, 52],
};

type Capture = () => string | null;

let capture: Capture | null = null;

/** Called by the scene; returns the unregister function. */
export function registerSnapshotCapture(fn: Capture): () => void {
  capture = fn;
  return () => {
    if (capture === fn) capture = null;
  };
}

/** Waits for `frames` animation frames (lets React/three apply the last state change). */
export function nextFrames(frames = 2): Promise<void> {
  return new Promise((resolve) => {
    const step = (n: number) => (n <= 0 ? resolve() : requestAnimationFrame(() => step(n - 1)));
    step(frames);
  });
}

export interface FallbackStem {
  slot: number;
  colorHex: string;
}

/**
 * The 3D snapshot when the scene is up, else a flat picture: cream background, a paper cone and a
 * dot per stem in its slot (the same layout as the preset cards).
 */
export function captureBouquetSnapshot(fallback: {
  stems: readonly FallbackStem[];
  paperHex: string;
}): string {
  try {
    const url = capture?.();
    if (url && url.startsWith('data:image/png')) return url;
  } catch {
    // fall through to the 2D picture
  }
  return flatSnapshot(fallback.stems, fallback.paperHex);
}

function flatSnapshot(stems: readonly FallbackStem[], paperHex: string): string {
  const size = SNAPSHOT_SIZE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'data:image/png;base64,';
  ctx.fillStyle = sceneColors.clear;
  ctx.fillRect(0, 0, size, size);
  // PREVIEW_AT is in a 100×100 box; scale to the canvas.
  const s = size / 100;
  ctx.fillStyle = paperHex;
  ctx.beginPath();
  ctx.moveTo(18 * s, 46 * s);
  ctx.lineTo(82 * s, 46 * s);
  ctx.lineTo(54 * s, 94 * s);
  ctx.lineTo(46 * s, 94 * s);
  ctx.closePath();
  ctx.fill();
  for (const stem of [...stems].sort((a, b) => a.slot - b.slot)) {
    const at = PREVIEW_AT[stem.slot];
    if (!at) continue;
    ctx.fillStyle = stem.colorHex;
    ctx.beginPath();
    ctx.arc(at[0] * s, at[1] * s, 11 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas.toDataURL('image/png');
}
