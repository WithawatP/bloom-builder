'use client';

// Diorama camera (SPEC §6 / A4): looks at the bouquet from the front, orbits at most ±25°
// horizontally and ±10° vertically, zooms within limits, never pans or spins round.
import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { type ComponentRef, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useBuilderUiStore } from '@/stores/builder-ui-store';

export const CAMERA_FOV = 30;
/** Point the camera orbits around: the middle of the bouquet. */
export const CAMERA_TARGET = new THREE.Vector3(0, 0.29, 0);
const ELEVATION = THREE.MathUtils.degToRad(6);
const AZIMUTH_LIMIT = THREE.MathUtils.degToRad(25);
const POLAR_LIMIT = THREE.MathUtils.degToRad(10);
/** The rotate button steps through these azimuths. */
const ROTATE_STEPS = [0, AZIMUTH_LIMIT, -AZIMUTH_LIMIT];
/** Half the size of what must stay in frame (bouquet + pedestal), in scene units. */
const FRAME = { halfHeight: 0.43, halfWidth: 0.33 };
/**
 * Pixels of the stage covered by overlays — the stem counter at the top, the drag hint at the
 * bottom (tablet/desktop) — so the bouquet is framed between them.
 */
const TOP_INSET_PX = 60;
const BOTTOM_INSET_PX = 28;

/**
 * Distance that fits the bouquet and pedestal in a viewport of this aspect ratio, leaving
 * `insetFraction` of the height free at the top.
 */
export function fitDistance(aspect: number, insetFraction = 0): number {
  const t = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
  const usable = 1 - insetFraction;
  return Math.max(FRAME.halfHeight / (t * usable), FRAME.halfWidth / (t * aspect));
}

function cameraPosition(distance: number, azimuth: number): THREE.Vector3 {
  const polar = Math.PI / 2 - ELEVATION;
  return new THREE.Vector3().setFromSphericalCoords(distance, polar, azimuth).add(CAMERA_TARGET);
}

export function CameraRig({ reducedMotion }: { reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  // Start from the current nonce so remounting the scene does not replay an old command.
  const handledNonce = useRef(useBuilderUiStore.getState().camera?.nonce ?? 0);
  const step = useRef(0);
  const command = useBuilderUiStore((s) => s.camera);
  const top = Math.min(TOP_INSET_PX, size.height * 0.2);
  const bottom = Math.min(BOTTOM_INSET_PX, size.height * 0.08);
  const distance = useMemo(
    () => fitDistance(size.width / size.height, (top + bottom) / size.height),
    [size.width, size.height, top, bottom],
  );
  const basePolar = Math.PI / 2 - ELEVATION;

  // Frame the bouquet whenever the viewport changes shape. The view offset centres the picture
  // in the space between the overlays, so the stem counter never covers the flowers.
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      const shift = -(top - bottom) / 2;
      camera.setViewOffset(size.width, size.height, 0, shift, size.width, size.height);
    }
    camera.position.copy(cameraPosition(distance, ROTATE_STEPS[step.current] ?? 0));
    camera.lookAt(CAMERA_TARGET);
    controls.current?.update();
    invalidate();
  }, [camera, distance, invalidate, top, bottom, size.width, size.height]);

  // Rotate / reset buttons: tween to the next step or back to the front view.
  useEffect(() => {
    // Only a new button press moves the camera (not a resize re-running this effect).
    if (!command || command.nonce === handledNonce.current) return;
    handledNonce.current = command.nonce;
    step.current = command.command === 'reset' ? 0 : (step.current + 1) % ROTATE_STEPS.length;
    const to = cameraPosition(distance, ROTATE_STEPS[step.current] ?? 0);
    const tween = gsap.to(camera.position, {
      x: to.x,
      y: to.y,
      z: to.z,
      duration: reducedMotion ? 0 : 0.6,
      ease: 'power2.inOut',
      onUpdate: () => {
        controls.current?.update();
        invalidate();
      },
    });
    return () => {
      tween.kill();
    };
  }, [command, camera, distance, invalidate, reducedMotion]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={CAMERA_TARGET}
      enablePan={false}
      enableDamping={!reducedMotion}
      dampingFactor={0.12}
      rotateSpeed={0.6}
      minAzimuthAngle={-AZIMUTH_LIMIT}
      maxAzimuthAngle={AZIMUTH_LIMIT}
      minPolarAngle={basePolar - POLAR_LIMIT}
      maxPolarAngle={basePolar + POLAR_LIMIT}
      minDistance={distance * 0.7}
      maxDistance={distance * 1.25}
    />
  );
}
