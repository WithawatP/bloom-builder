// Bouquet snapshot for checkout (docs/SPEC.md §6 Snapshot): an 800×800 WebP (PNG where the browser
// cannot encode WebP) of the bouquet from the standard front view. The 3D scene registers a capture function while it is mounted
// (SnapshotCapture in BuilderScene); without WebGL a flat 2D picture stands in, so checkout always
// has an image.
import {
  sceneColors,
  SNAPSHOT_MAX_BYTES,
  SNAPSHOT_SIZE_PX,
  SNAPSHOT_TARGET_BYTES,
  SNAPSHOT_WEBP_QUALITY,
} from '@bloom-builder/shared';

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

/** Decoded size of a base64 data URL. */
export function dataUrlBytes(url: string): number {
  const base64 = url.slice(url.indexOf(',') + 1);
  return (
    Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0)
  );
}

/** WebP qualities tried in turn until the file fits SNAPSHOT_TARGET_BYTES. */
const WEBP_QUALITIES = [SNAPSHOT_WEBP_QUALITY, 0.75, 0.65, 0.5];

/**
 * The canvas as a WebP data URL at SNAPSHOT_WEBP_QUALITY, stepping the quality down until it is at
 * most SNAPSHOT_TARGET_BYTES (the smallest one if none is, as long as it is within the api's
 * SNAPSHOT_MAX_BYTES). Browsers without a WebP encoder hand back PNG from toDataURL('image/webp');
 * then it is a PNG.
 */
export function encodeSnapshot(canvas: Pick<HTMLCanvasElement, 'toDataURL'>): string {
  let smallest: string | null = null;
  for (const quality of WEBP_QUALITIES) {
    const url = canvas.toDataURL('image/webp', quality);
    if (!url.startsWith('data:image/webp')) break;
    if (dataUrlBytes(url) <= SNAPSHOT_TARGET_BYTES) return url;
    smallest = url;
  }
  if (smallest && dataUrlBytes(smallest) <= SNAPSHOT_MAX_BYTES) return smallest;
  return canvas.toDataURL('image/png');
}

const SNAPSHOT_DATA_URL = /^data:image\/(?:webp|png);base64,/;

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
    if (url && SNAPSHOT_DATA_URL.test(url)) return url;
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
  return encodeSnapshot(canvas);
}
