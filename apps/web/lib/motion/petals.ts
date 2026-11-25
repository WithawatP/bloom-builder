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

export interface PetalOrigin {
  x: number;
  y: number;
}

/** Where a burst starts: an element's centre, or the upper middle of the screen. */
export function originOf(element?: Element | null): PetalOrigin {
  if (element) {
    const rect = element.getBoundingClientRect();
    if (rect.width > 0) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight * 0.35 };
}

/**
 * A short burst of falling petals (M5.4, `petals` token): a preset saved, an order paid. Plain
 * DOM + Web Animations in a fixed, pointer-transparent layer that removes itself — no library, no
 * React state. Nothing under reduced motion (DESIGN.md §8) or without the Web Animations API.
 */
export function burstPetals(origin: PetalOrigin = originOf()): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (typeof Element.prototype.animate !== 'function') return;

  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'petal-burst';
  Object.assign(layer.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    overflow: 'hidden',
    zIndex: '60',
  });
  // Into the layout's layer, so a burst keeps falling while the page changes under it.
  (document.getElementById(CELEBRATION_LAYER_ID) ?? document.body).appendChild(layer);

  const duration = themeMotion.durationMs.petals;
  const easing = `cubic-bezier(${themeMotion.petalsEase.join(', ')})`;
  const count = themeMotion.petalCount;
  const animations: Animation[] = [];
  for (let i = 0; i < count; i++) {
    const petal = document.createElement('span');
    const size = 9 + Math.random() * 7;
    Object.assign(petal.style, {
      position: 'absolute',
      left: `${origin.x - size / 2}px`,
      top: `${origin.y - size / 2}px`,
      width: `${size}px`,
      height: `${size * 1.25}px`,
      // A petal: round on two opposite corners, pointed on the others.
      borderRadius: '70% 10% 70% 10%',
      background: PETAL_COLORS[i % PETAL_COLORS.length],
      opacity: '0',
    });
    layer.appendChild(petal);
    // Fan out upwards and sideways, then fall and sway while fading.
    const angle =
      -Math.PI / 2 + (i / (count - 1) - 0.5) * Math.PI * 1.1 + (Math.random() - 0.5) * 0.3;
    const reach = 70 + Math.random() * 60;
    const dx = Math.cos(angle) * reach;
    const dy = Math.sin(angle) * reach;
    const fall = 110 + Math.random() * 70;
    const sway = (Math.random() - 0.5) * 40;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (200 + Math.random() * 240);
    animations.push(
      petal.animate(
        [
          { transform: 'translate(0, 0) rotate(0deg) scale(0.4)', opacity: 0 },
          {
            transform: `translate(${dx}px, ${dy}px) rotate(${spin * 0.35}deg) scale(1)`,
            opacity: 1,
            offset: 0.3,
          },
          {
            transform: `translate(${dx + sway}px, ${dy + fall}px) rotate(${spin}deg) scale(0.9)`,
            opacity: 0,
          },
        ],
        { duration, easing, delay: Math.random() * 80, fill: 'forwards' },
      ),
    );
  }
  void Promise.allSettled(animations.map((a) => a.finished)).then(() => layer.remove());
}
