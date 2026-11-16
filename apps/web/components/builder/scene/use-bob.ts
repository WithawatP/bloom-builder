'use client';

// Slow up-and-down drift of the floating bouquet (docs/SPEC.md §6), desktop only. The canvas
// renders on demand, so the drift is the only thing that would keep it drawing every frame: it
// fades out in a hidden tab and after BOB.idleMs without interaction, and fades back in on the next
// pointer, wheel or key event, bouquet change or camera command (camera-config.ts `shouldBob`).
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { type RefObject, useEffect } from 'react';
import type * as THREE from 'three';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BOB, type CameraMode, shouldBob } from './camera-config';

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const;

export function useBob(
  target: RefObject<THREE.Object3D | null>,
  mode: CameraMode,
  reducedMotion: boolean,
) {
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const node = target.current;
    if (!node || !shouldBob({ mode, reducedMotion, hidden: false, idleMs: 0 })) return;

    const drift = { fade: 0 };
    let ticking = false;
    let running = false;
    let lastActivity = performance.now();
    let idleTimer: ReturnType<typeof setTimeout> | undefined;

    const tick = (time: number) => {
      node.position.y =
        BOB.amplitude * drift.fade * Math.sin((time / BOB.periodSeconds) * Math.PI * 2);
      invalidate();
    };
    const stopTicking = () => {
      if (ticking) gsap.ticker.remove(tick);
      ticking = false;
      node.position.y = 0;
      invalidate();
    };

    function update() {
      const idleMs = performance.now() - lastActivity;
      const run = shouldBob({ mode, reducedMotion, hidden: document.hidden, idleMs });
      clearTimeout(idleTimer);
      if (run) {
        idleTimer = setTimeout(update, BOB.idleMs - idleMs + 50);
        if (running) return;
        running = true;
        if (!ticking) gsap.ticker.add(tick);
        ticking = true;
        gsap.to(drift, { fade: 1, duration: BOB.fadeSeconds, overwrite: true });
      } else {
        if (!running) return;
        running = false;
        if (document.hidden) {
          // No frames are drawn in a hidden tab anyway: stop at once.
          gsap.killTweensOf(drift);
          drift.fade = 0;
          stopTicking();
          return;
        }
        gsap.to(drift, {
          fade: 0,
          duration: BOB.fadeSeconds,
          overwrite: true,
          onComplete: stopTicking,
        });
      }
    }

    const onActivity = () => {
      lastActivity = performance.now();
      if (!running) update();
    };

    for (const type of ACTIVITY_EVENTS) {
      window.addEventListener(type, onActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', update);
    const offBouquet = useBuilderStore.subscribe(onActivity);
    const offCamera = useBuilderUiStore.subscribe((state, previous) => {
      if (state.camera !== previous.camera) onActivity();
    });
    update();

    return () => {
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity);
      document.removeEventListener('visibilitychange', update);
      offBouquet();
      offCamera();
      clearTimeout(idleTimer);
      gsap.killTweensOf(drift);
      stopTicking();
    };
  }, [target, mode, reducedMotion, invalidate]);
}
