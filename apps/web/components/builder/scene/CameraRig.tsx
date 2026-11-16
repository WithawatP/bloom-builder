'use client';

// Camera of the builder (SPEC §6 "มุมกล้อง"). The rules per layout live in camera-config.ts: the
// desktop layout orbits freely round the bouquet (rotate = +90°), the mobile layout (phones,
// portrait iPads) keeps the ±25° diorama view (rotate = 0 → +25° → −25°). Button moves tween the spherical angles, so a quarter turn
// sweeps round the bouquet instead of cutting through it.
import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import {
  BASE_POLAR,
  CAMERA_FOV,
  CAMERA_RULES,
  CAMERA_TARGET,
  CAMERA_TWEEN_SECONDS,
  type CameraMode,
  COMPACT_ROTATE_STEPS,
  FRAME,
  nextCompactStep,
  nextDesktopAzimuth,
  resetAzimuth,
  TOP_INSET_PX,
} from './camera-config';

export const TARGET = new THREE.Vector3(CAMERA_TARGET.x, CAMERA_TARGET.y, CAMERA_TARGET.z);

/**
 * Distance that fits the bouquet and pedestal in a viewport of this aspect ratio, leaving
 * `insetFraction` of the height free at the top.
 */
export function fitDistance(aspect: number, insetFraction = 0): number {
  const t = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
  const usable = 1 - insetFraction;
  return Math.max(FRAME.halfHeight / (t * usable), FRAME.halfWidth / (t * aspect));
}

export function CameraRig({ mode, reducedMotion }: { mode: CameraMode; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  // Start from the current nonce so remounting the scene does not replay an old command.
  const handledNonce = useRef(useBuilderUiStore.getState().camera?.nonce ?? 0);
  const compactStep = useRef(0);
  const tween = useRef<gsap.core.Tween | null>(null);
  const command = useBuilderUiStore((s) => s.camera);
  const rules = CAMERA_RULES[mode];
  // The desktop stem counter sits over the top of the stage; the compact one is in a corner.
  const top = mode === 'desktop' ? Math.min(TOP_INSET_PX, size.height * 0.2) : 0;
  const distance = useMemo(
    () => fitDistance(size.width / size.height, top / size.height),
    [size.width, size.height, top],
  );

  const place = useCallback(
    (spherical: THREE.Spherical) => {
      camera.position.setFromSpherical(spherical).add(TARGET);
      camera.lookAt(TARGET);
      controls.current?.update();
      invalidate();
    },
    [camera, invalidate],
  );

  const current = useCallback(
    () => new THREE.Spherical().setFromVector3(camera.position.clone().sub(TARGET)),
    [camera],
  );

  /** Tween the camera to these spherical angles (instantly under reduced motion). */
  const moveTo = useCallback(
    (to: { theta: number; phi?: number; radius?: number }) => {
      tween.current?.kill();
      const from = current();
      const state = { theta: from.theta, phi: from.phi, radius: from.radius };
      const target = { theta: to.theta, phi: to.phi ?? from.phi, radius: to.radius ?? from.radius };
      if (reducedMotion) {
        place(new THREE.Spherical(target.radius, target.phi, target.theta));
        return;
      }
      tween.current = gsap.to(state, {
        ...target,
        duration: CAMERA_TWEEN_SECONDS,
        ease: 'power2.inOut',
        onUpdate: () => place(new THREE.Spherical(state.radius, state.phi, state.theta)),
      });
    },
    [current, place, reducedMotion],
  );

  useEffect(() => () => void tween.current?.kill(), []);

  // The view offset frames the bouquet below the stem counter overlay.
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.setViewOffset(size.width, size.height, 0, -top / 2, size.width, size.height);
    }
    invalidate();
  }, [camera, invalidate, top, size.width, size.height]);

  // Fit the distance to the viewport, keeping the angles the visitor picked.
  const placed = useRef(false);
  useEffect(() => {
    if (!placed.current) {
      placed.current = true;
      place(new THREE.Spherical(distance, BASE_POLAR, 0));
      return;
    }
    const s = current();
    s.radius = distance;
    place(s);
  }, [distance, current, place]);

  // Crossing the desktop breakpoint: back to the front view of the new mode.
  const lastMode = useRef(mode);
  useEffect(() => {
    if (lastMode.current === mode) return;
    lastMode.current = mode;
    compactStep.current = 0;
    tween.current?.kill();
    place(new THREE.Spherical(distance, BASE_POLAR, 0));
  }, [mode, distance, place]);

  // Rotate / reset buttons.
  useEffect(() => {
    // Only a new button press moves the camera (not a resize re-running this effect).
    if (!command || command.nonce === handledNonce.current) return;
    handledNonce.current = command.nonce;
    const theta = current().theta;
    if (command.command === 'reset') {
      compactStep.current = 0;
      moveTo({ theta: resetAzimuth(theta), phi: BASE_POLAR, radius: distance });
    } else if (mode === 'desktop') {
      moveTo({ theta: nextDesktopAzimuth(theta) });
    } else {
      compactStep.current = nextCompactStep(compactStep.current);
      moveTo({ theta: COMPACT_ROTATE_STEPS[compactStep.current] ?? 0 });
    }
  }, [command, current, distance, mode, moveTo]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={TARGET}
      enablePan={false}
      enableDamping={!reducedMotion}
      dampingFactor={0.12}
      rotateSpeed={0.6}
      minAzimuthAngle={rules.minAzimuth}
      maxAzimuthAngle={rules.maxAzimuth}
      minPolarAngle={rules.minPolar}
      maxPolarAngle={rules.maxPolar}
      minDistance={distance * rules.minZoom}
      maxDistance={distance * rules.maxZoom}
    />
  );
}
