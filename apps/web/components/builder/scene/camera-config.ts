// Every camera and stage-motion value of the 3D builder, in one place (docs/SPEC.md §6 "มุมกล้อง").
// Pure TypeScript (no three.js) so the rules are unit-tested.
//
// The mode follows the builder layout (lib/builder/layout-mode.ts: width + orientation):
// - desktop layout (≥ 1024px landscape): free 360° orbit round the bouquet, tilt limited so the
//   camera never looks straight down or from underneath, limited zoom, no pan. The rotate button
//   turns +90° at a time.
// - compact (mobile layout, portrait iPads included): the diorama view — ±25° horizontally; tilt
//   from the desktop's top limit (55° from vertical, so the visitor can look down into the bouquet,
//   M4.5) to 10° below the default view; the rotate button cycles 0 → +25° → −25°.
import type { LayoutMode } from '@/lib/builder/layout-mode';

const deg = (degrees: number) => (degrees * Math.PI) / 180;

export type CameraMode = 'desktop' | 'compact';

export function cameraModeFor(layout: LayoutMode): CameraMode {
  return layout === 'desktop' ? 'desktop' : 'compact';
}

export const CAMERA_FOV = 30;
/** Point the camera orbits around (scene units): the middle of the cloud + bouquet set. */
export const CAMERA_TARGET = { x: 0, y: 0.155, z: 0 } as const;
/** Default view: a little above the bouquet, looking straight at its front. */
export const CAMERA_ELEVATION = deg(6);
/** Polar angle (from straight up) of the default view. */
export const BASE_POLAR = Math.PI / 2 - CAMERA_ELEVATION;
/** Half the size of what must stay in frame: the cloud's ground shadow to the top of the back paper. */
export const FRAME = { halfHeight: 0.35, halfWidth: 0.25 } as const;
/** Pixels of the stage covered by the desktop stem counter, so the bouquet is framed below it. */
export const TOP_INSET_PX = 60;
export const CAMERA_TWEEN_SECONDS = 0.6;

export interface CameraRules {
  minAzimuth: number;
  maxAzimuth: number;
  minPolar: number;
  maxPolar: number;
  /** Zoom range as factors of the distance that fits the bouquet. */
  minZoom: number;
  maxZoom: number;
}

export const CAMERA_RULES: Readonly<Record<CameraMode, CameraRules>> = {
  desktop: {
    minAzimuth: Number.NEGATIVE_INFINITY,
    maxAzimuth: Number.POSITIVE_INFINITY,
    // 55° from vertical at most (never a top-down view) to level (never from below).
    minPolar: deg(55),
    maxPolar: deg(90),
    minZoom: 0.75,
    maxZoom: 1.3,
  },
  compact: {
    minAzimuth: -deg(25),
    maxAzimuth: deg(25),
    // Look down into the bouquet as far as on desktop (M4.5); no lower than before (a 4° look up
    // at the cloud's side, never its underside).
    minPolar: deg(55),
    maxPolar: BASE_POLAR + deg(10),
    minZoom: 0.7,
    maxZoom: 1.25,
  },
};

/** Azimuths the compact rotate button steps through. */
export const COMPACT_ROTATE_STEPS = [0, deg(25), -deg(25)] as const;
export const DESKTOP_ROTATE_STEP = deg(90);

export function nextCompactStep(step: number): number {
  return (step + 1) % COMPACT_ROTATE_STEPS.length;
}

/** Desktop rotate: snap to the nearest quarter turn, then go one quarter further. */
export function nextDesktopAzimuth(current: number): number {
  return (Math.round(current / DESKTOP_ROTATE_STEP) + 1) * DESKTOP_ROTATE_STEP;
}

/** `angle` wrapped to (−π, π]. */
export function wrapAngle(angle: number): number {
  const wrapped = angle - 2 * Math.PI * Math.floor((angle + Math.PI) / (2 * Math.PI));
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

/** The front view (azimuth 0 modulo a full turn) closest to `current`: reset takes the short way. */
export function resetAzimuth(current: number): number {
  return current - wrapAngle(current);
}

// ---- Floating bouquet

/** Slow up-and-down drift of the cloud with the bouquet on it (desktop only). */
export const BOB = {
  amplitude: 0.006,
  periodSeconds: 3.6,
  /** Seconds to fade the drift in or out. */
  fadeSeconds: 0.6,
  /** Stop drifting after this long without any interaction (resumes on the next one). */
  idleMs: 8000,
} as const;

/**
 * Should the bouquet drift right now? Only on desktop, never under reduced motion, never in a
 * hidden tab and never after BOB.idleMs without interaction — so the demand-driven canvas stops
 * rendering when nobody is looking.
 */
export function shouldBob(input: {
  mode: CameraMode;
  reducedMotion: boolean;
  hidden: boolean;
  idleMs: number;
}): boolean {
  return (
    input.mode === 'desktop' && !input.reducedMotion && !input.hidden && input.idleMs < BOB.idleMs
  );
}
