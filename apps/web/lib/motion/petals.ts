'use client';

import { seedPalette, themeColors, themeMotion } from '@bloom-builder/shared';

/** Petal colours: the flower palette (DESIGN.md §7) minus the whites, which vanish on cream. */
const PETAL_COLORS = [
  seedPalette.flowers.rosePink,
  seedPalette.flowers.roseRed,
  seedPalette.flowers.peony,
  seedPalette.flowers.tulip,
  seedPalette.flowers.hydrangea,
  themeColors.salmon,
];

/** The layer the locale layout mounts for bursts (CelebrationLayer), kept across pages. */
export const CELEBRATION_LAYER_ID = 'celebration-layer';

/** How many petals one burst has on a screen this wide (DESIGN.md §8 `petals`: 20 → 36). */
export function petalCountFor(width: number): number {
  const { phone, desktop, phoneWidth, desktopWidth } = themeMotion.petalCount;
  const t = Math.min(1, Math.max(0, (width - phoneWidth) / (desktopWidth - phoneWidth)));
  return Math.round(phone + (desktop - phone) * t);
}

export interface Petal {
  /** Start, px from the top-left of the screen. */
  x: number;
  y: number;
  size: number;
  color: string;
  /** Small hop up first (negative), then the fall and the sideways drift, px. */
  kick: number;
  fall: number;
  sway: number;
  /** Total turn, degrees (either way). */
  spin: number;
  /** Narrowest scaleX mid-fall: the petal flips like a leaf. */
  flutter: number;
  durationMs: number;
  delayMs: number;
}

/**
 * One burst over a `width` × `height` screen. The width is cut into equal bands with one petal in
 * each (at a random spot inside it), so petals cover the whole screen and never bunch in the
 * middle; they start in the top third and fall about half to four fifths of the height. Size,
 * speed, drift and spin are random per petal.
 */
export function planPetals(width: number, height: number, random = Math.random): Petal[] {
  const count = petalCountFor(width);
  const base = themeMotion.durationMs.petals;
  return Array.from({ length: count }, (_, i) => {
    const size = 9 + random() * 9;
    const drift = 24 + random() * 30;
    return {
      x: ((i + random()) / count) * width - size / 2,
      y: height * (0.02 + random() * 0.28),
      size,
      color: PETAL_COLORS[i % PETAL_COLORS.length]!,
      kick: -(16 + random() * 30),
      fall: height * (0.45 + random() * 0.35),
      sway: (random() < 0.5 ? -1 : 1) * drift,
      spin: (random() < 0.5 ? -1 : 1) * (180 + random() * 360),
      flutter: 0.35 + random() * 0.35,
      durationMs: Math.round(base * (0.75 + random() * 0.45)),
      delayMs: Math.round(random() * 250),
    };
  });
}

function keyframes(p: Petal): Keyframe[] {
  const at = (dx: number, dy: number, turn: number, sx: number, sy = sx) =>
    `translate3d(${p.x + dx}px, ${p.y + dy}px, 0) rotate(${turn}deg) scale(${sx}, ${sy})`;
  return [
    { transform: at(0, 0, 0, 0.3), opacity: 0 },
    { transform: at(p.sway * 0.1, p.kick, p.spin * 0.15, 1), opacity: 1, offset: 0.15 },
    {
      transform: at(p.sway * 0.6, p.kick + p.fall * 0.45, p.spin * 0.5, p.flutter, 1),
      opacity: 1,
      offset: 0.5,
    },
    {
      transform: at(p.sway * 0.35, p.kick + p.fall * 0.8, p.spin * 0.8, 1),
      opacity: 0.85,
      offset: 0.8,
    },
    { transform: at(p.sway, p.kick + p.fall, p.spin, 0.9), opacity: 0 },
  ];
}

/**
 * A burst of falling petals across the whole screen (M5.4, `petals` token): starting a bouquet,
 * an order placed or paid, a preset saved. Plain DOM + Web Animations (transform and opacity
 * only, so phones keep it on the compositor) in the layout's pointer-transparent layer; the burst
 * removes itself when the last petal lands. Nothing under reduced motion (DESIGN.md §8) or
 * without the Web Animations API.
 */
export function burstPetals(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (typeof Element.prototype.animate !== 'function') return;

  const burst = document.createElement('div');
  burst.setAttribute('aria-hidden', 'true');
  burst.dataset.testid = 'petal-burst';
  Object.assign(burst.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    overflow: 'hidden',
    zIndex: '60',
  });
  // Into the layout's layer, so a burst keeps falling while the page changes under it.
  (document.getElementById(CELEBRATION_LAYER_ID) ?? document.body).appendChild(burst);

  const easing = `cubic-bezier(${themeMotion.petalsEase.join(', ')})`;
  const animations = planPetals(window.innerWidth, window.innerHeight).map((petal) => {
    const el = document.createElement('span');
    Object.assign(el.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: `${petal.size}px`,
      height: `${petal.size * 1.25}px`,
      // A petal: round on two opposite corners, pointed on the others.
      borderRadius: '70% 10% 70% 10%',
      background: petal.color,
      opacity: '0',
      willChange: 'transform, opacity',
    });
    burst.appendChild(el);
    return el.animate(keyframes(petal), {
      duration: petal.durationMs,
      delay: petal.delayMs,
      easing,
      fill: 'forwards',
    });
  });
  void Promise.allSettled(animations.map((a) => a.finished)).then(() => burst.remove());
}
