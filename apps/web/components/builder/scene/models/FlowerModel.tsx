'use client';

// One flower in the bouquet: its Blender .glb when available (docs/SPEC.md §7), otherwise the
// procedural placeholder. The model contract: origin at the bottom of the stem, Y-up, and the
// materials by name —
//   Petal  → recoloured from flower.colorHex (one model serves every colour of a flower)
//   Stem, Leaf, Center → fixed colours from the file
// Vertex colours (COLOR_0) hold grey ambient occlusion that multiplies the material colour.
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { cloneWithMaterials } from './clone-model';
import { ProceduralFlower } from './ProceduralFlower';
import { proceduralVariant, resolveFlowerModel } from './registry';

/**
 * Start fetching one flower's model (M6.5: models load only for flowers in the bouquet or on a
 * card in view, never all of them when the page opens). Safe to call often: useGLTF caches by URL.
 */
export function preloadFlowerModel(modelKey: string): void {
  const source = resolveFlowerModel({ modelKey });
  if (source.kind === 'gltf') useGLTF.preload(source.url);
}

function GltfFlower({ url, colorHex }: { url: string; colorHex: string }) {
  const { scene } = useGLTF(url);
  const invalidate = useThree((s) => s.invalidate);

  // Each stem gets its own copy with its own materials, so recolouring, highlight and fade stay
  // per stem and never touch the cached ones.
  const { model, petals } = useMemo(() => {
    const copy = cloneWithMaterials(scene);
    const found: THREE.MeshStandardMaterial[] = [];
    copy.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      // The bouquet's real-time shadow (BuilderScene KeyLight): flowers cast and receive.
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const ao = mesh.geometry.hasAttribute('color');
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (ao && !material.vertexColors) {
          material.vertexColors = true;
          material.needsUpdate = true;
        }
        if (material instanceof THREE.MeshStandardMaterial && material.name === 'Petal') {
          found.push(material);
        }
      }
    });
    return { model: copy, petals: found };
  }, [scene]);

  useLayoutEffect(() => {
    for (const petal of petals) petal.color.set(colorHex);
    invalidate();
  }, [petals, colorHex, invalidate]);

  useEffect(
    () => () => {
      model.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
      });
    },
    [model],
  );

  return <primitive object={model} />;
}

/**
 * The model for one flower: its Blender .glb when available, otherwise the procedural
 * placeholder (also shown while the .glb loads).
 */
export function FlowerModel({ modelKey, colorHex }: { modelKey: string; colorHex: string }) {
  const source = resolveFlowerModel({ modelKey });
  const fallback = <ProceduralFlower variant={proceduralVariant(modelKey)} color={colorHex} />;
  if (source.kind === 'procedural') return fallback;
  return (
    <Suspense fallback={fallback}>
      <GltfFlower url={source.url} colorHex={colorHex} />
    </Suspense>
  );
}
