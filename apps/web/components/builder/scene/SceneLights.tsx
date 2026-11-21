'use client';

// Lights of the bouquet scene (DESIGN.md §7), shared by the builder and the home page hero:
// hemisphere + key light with the bouquet's real-time shadow + fill.
import { sceneColors, sceneLighting } from '@bloom-builder/shared';
import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CameraMode } from './camera-config';
import { CLOUD_TOP_Y } from './CloudModel';

/**
 * DESIGN.md §7 intensities were tuned in three's legacy light units; three.js uses physically
 * based units since r155 (≈ ×π darker). This restores the look, a little under π.
 */
export const LIGHT_UNIT_SCALE = 2.4;
/** Height of the bottom of the bouquet: floating a little above the cloud. */
export const BOUQUET_Y = CLOUD_TOP_Y;

/** Where the key light aims and its shadow camera centres: the middle of the floating bouquet. */
const SHADOW_CENTRE = new THREE.Vector3(0, BOUQUET_Y + 0.24, 0);
/** How far up the key direction the light (and its shadow camera) sits from that centre. */
const KEY_DISTANCE = 1.2;

/**
 * Key light (DESIGN.md §7) with the real-time shadow of the bouquet: an orthographic shadow camera
 * just big enough for the bouquet, so 1024² texels go a long way.
 */
export function KeyLight({ mode }: { mode: CameraMode }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const invalidate = useThree((s) => s.invalidate);
  const { shadow } = sceneLighting;
  const mapSize = mode === 'desktop' ? shadow.mapSize : shadow.mapSizeMobile;
  const position = useMemo(() => {
    const dir = new THREE.Vector3(...sceneLighting.keyPosition).normalize();
    return SHADOW_CENTRE.clone().addScaledVector(dir, KEY_DISTANCE);
  }, []);

  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.copy(SHADOW_CENTRE);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera;
    cam.left = cam.bottom = -shadow.extent;
    cam.right = cam.top = shadow.extent;
    cam.near = KEY_DISTANCE - 0.5;
    cam.far = KEY_DISTANCE + 0.5;
    cam.updateProjectionMatrix();
    l.shadow.mapSize.set(mapSize, mapSize);
    l.shadow.map?.dispose();
    l.shadow.map = null;
    l.shadow.radius = shadow.radius;
    l.shadow.intensity = shadow.intensity;
    l.shadow.bias = shadow.bias;
    l.shadow.normalBias = shadow.normalBias;
    l.shadow.needsUpdate = true;
    invalidate();
  }, [mapSize, shadow, invalidate]);

  return (
    <directionalLight
      ref={light}
      position={position}
      color={sceneColors.directional}
      intensity={sceneLighting.keyIntensity * LIGHT_UNIT_SCALE}
      castShadow
    />
  );
}

/** Every light of the scene. */
export function SceneLights({ mode }: { mode: CameraMode }) {
  return (
    <>
      <hemisphereLight
        args={[
          sceneColors.hemisphereSky,
          sceneColors.hemisphereGround,
          sceneLighting.hemisphereIntensity * LIGHT_UNIT_SCALE,
        ]}
      />
      <KeyLight mode={mode} />
      <directionalLight
        position={[...sceneLighting.fillPosition]}
        color={sceneColors.fill}
        intensity={sceneLighting.fillIntensity * LIGHT_UNIT_SCALE}
      />
    </>
  );
}
