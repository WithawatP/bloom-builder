'use client';

// Registers the checkout snapshot (lib/builder/snapshot.ts, SPEC §6): one frame of the bouquet from
// the standard front view, 800×800, without moving the visitor's own camera. The drawing buffer is
// resized for that one render and read back in the same task, then restored.
import { SNAPSHOT_SIZE_PX } from '@bloom-builder/shared';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import { encodeSnapshot, registerSnapshotCapture } from '@/lib/builder/snapshot';
import { BASE_POLAR, CAMERA_FOV } from './camera-config';
import { fitDistance, TARGET } from './CameraRig';

export function SnapshotCapture() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(
    () =>
      registerSnapshotCapture(() => {
        const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.05, 20);
        camera.position.setFromSpherical(new THREE.Spherical(fitDistance(1), BASE_POLAR, 0));
        camera.position.add(TARGET);
        camera.lookAt(TARGET);
        camera.updateMatrixWorld();

        const size = gl.getSize(new THREE.Vector2());
        const ratio = gl.getPixelRatio();
        try {
          gl.setPixelRatio(1);
          gl.setSize(SNAPSHOT_SIZE_PX, SNAPSHOT_SIZE_PX, false); // CSS size untouched
          gl.render(scene, camera);
          return encodeSnapshot(gl.domElement); // WebP, read back in the same task
        } finally {
          gl.setPixelRatio(ratio);
          gl.setSize(size.x, size.y, false);
          invalidate();
        }
      }),
    [gl, scene, invalidate],
  );

  return null;
}
