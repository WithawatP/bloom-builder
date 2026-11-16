'use client';

import { useGLTF } from '@react-three/drei';
import { Suspense, useMemo } from 'react';
import { cloneWithMaterials } from './clone-model';
import { ProceduralFlower } from './ProceduralFlower';
import { proceduralVariant, resolveFlowerModel } from './registry';

function GltfFlower({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  // Each stem gets its own copy (and its own materials, so highlight/fade stay per stem).
  const clone = useMemo(() => cloneWithMaterials(scene), [scene]);
  return <primitive object={clone} />;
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
      <GltfFlower url={source.url} />
    </Suspense>
  );
}
