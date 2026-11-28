import { themeColors } from '@bloom-builder/shared';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { type Pose } from './poses';

export const DRAG_THRESHOLD_PX = 4;

/** A drop counts on a target whose head is this close on screen (at least). */
export const MIN_DROP_RADIUS_PX = 28;

const GLIDE_SECONDS = 0.45;

export const SELECTED_SCALE = 1.06;

export const HOVER_SCALE = 1.08;

export const UP = new THREE.Vector3(0, 1, 0);

export const highlight = new THREE.Color(themeColors.olive);

export const black = new THREE.Color(0x000000);

/** The canvas cursor: grab over a stem, grabbing while one is held, pointer over a tappable slot. */
export function setCursor(canvas: HTMLCanvasElement, cursor: '' | 'grab' | 'grabbing' | 'pointer') {
  canvas.style.cursor = cursor;
}

/** Turn the orbit controls off while a stem is dragged (they share the canvas pointer events). */
export function setOrbitEnabled(controls: unknown, enabled: boolean) {
  if (controls && typeof controls === 'object' && 'enabled' in controls) {
    (controls as { enabled: boolean }).enabled = enabled;
  }
}

export function eachMaterial(root: THREE.Object3D, fn: (m: THREE.MeshStandardMaterial) => void) {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) if (m instanceof THREE.MeshStandardMaterial) fn(m);
  });
}

export function bezier(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
) {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u)
    .addScaledVector(b, 2 * u * t)
    .addScaledVector(c, t * t);
}

/** Tweens a node from wherever it is now to `pose` (or jumps there under reduced motion). */
export function useGlide(reducedMotion: boolean) {
  const invalidate = useThree((s) => s.invalidate);
  const tween = useRef<gsap.core.Tween | null>(null);
  useEffect(() => () => void tween.current?.kill(), []);
  return useCallback(
    (node: THREE.Object3D, pose: Pose) => {
      tween.current?.kill();
      if (reducedMotion) {
        node.position.copy(pose.position);
        node.quaternion.copy(pose.quaternion);
        invalidate();
        return;
      }
      const fromPosition = node.position.clone();
      const fromQuaternion = node.quaternion.clone();
      const progress = { t: 0 };
      tween.current = gsap.to(progress, {
        t: 1,
        duration: GLIDE_SECONDS,
        ease: 'power2.inOut',
        onUpdate: () => {
          node.position.lerpVectors(fromPosition, pose.position, progress.t);
          node.quaternion.slerpQuaternions(fromQuaternion, pose.quaternion, progress.t);
          invalidate();
        },
      });
    },
    [invalidate, reducedMotion],
  );
}
