import type * as THREE from 'three';

/**
 * A copy of a loaded glTF scene for one instance, with its own materials: useGLTF caches one scene
 * per URL, so recolouring or highlighting must never touch the shared materials.
 */
export function cloneWithMaterials(scene: THREE.Object3D): THREE.Object3D {
  const copy = scene.clone(true);
  copy.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((m) => m.clone())
        : mesh.material.clone();
    }
  });
  return copy;
}
