// three.js transform of a flower standing in a bouquet spot (lib/builder/bouquet-layout.ts), shared
// by the builder's stems and the home page hero.
import * as THREE from 'three';
import { stemPose } from '@/lib/builder/bouquet-layout';
import { type Spot, spotKey } from '@/lib/builder/slots';

const UP = new THREE.Vector3(0, 1, 0);

export interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

const poseCache = new Map<string, Pose>();
/** three.js transform of a flower standing in `spot` (cached: poses never change). */
export function poseFor(spot: Spot): Pose {
  const key = spotKey(spot);
  let pose = poseCache.get(key);
  if (!pose) {
    const { bottom, direction, spin } = stemPose(spot);
    pose = {
      position: new THREE.Vector3(bottom.x, bottom.y, bottom.z),
      quaternion: new THREE.Quaternion()
        .setFromUnitVectors(UP, new THREE.Vector3(direction.x, direction.y, direction.z))
        .multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin)),
    };
    poseCache.set(key, pose);
  }
  return pose;
}
