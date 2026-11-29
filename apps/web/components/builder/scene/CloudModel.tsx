'use client';

// The cloud the bouquet stands on (docs/SPEC.md §6, DESIGN.md §7, M6.4): /models/cloud.glb from
// assets/blender/scripts/build_cloud.py — low-poly puffs in one lump with a flat stand on top.
// Model contract: Y-up, origin = the middle of the flat top, one material `Cloud` (recoloured
// here from sceneColors.pedestalTop), COLOR_0 = baked AO. Without the file (or while it loads) the
// procedural pedestal of M3 stands in. The cloud takes no part in the bouquet's real-time shadow.
//
// Shadows are soft blobs (a radial-gradient texture on a plane, drawn once — no ContactShadows
// render pass): GroundShadow, an oval under the floating cloud that shrinks and fades as the cloud
// drifts up, so the set reads as resting just above the page; FootShadow, a small one on the
// cloud's flat top where the bottom of the bouquet stands.
import { sceneColors, sceneLighting } from '@bloom-builder/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { forwardRef, type RefObject, Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { scenePartShown } from '@/lib/builder/scene-drawn';
import type { BouquetSize } from '@/lib/builder/slots';
import { BOB } from './camera-config';
import { cloneWithMaterials } from './models/clone-model';
import { CloudPedestal } from './Props';

export const CLOUD_MODEL_URL = '/models/cloud.glb';
/** Set when public/models/cloud.glb exists (the procedural pedestal is the fallback). */
export const CLOUD_MODEL_AVAILABLE = true;
/** Height of the cloud's flat top (its origin): the bottom of the bouquet stands here. */
export const CLOUD_TOP_Y = 0.016;
/** Lowest point of the cloud model below its top (build_cloud.py prints it). */
const CLOUD_DEPTH = 0.141;
/** Where the page "is" under the cloud: the cloud floats a little above it. */
export const GROUND_Y = CLOUD_TOP_Y - CLOUD_DEPTH - sceneLighting.groundShadow.gap;

if (CLOUD_MODEL_AVAILABLE) useGLTF.preload(CLOUD_MODEL_URL);

function GltfCloud() {
  const { scene } = useGLTF(CLOUD_MODEL_URL);
  const model = useMemo(() => {
    const copy = cloneWithMaterials(scene);
    copy.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const ao = mesh.geometry.hasAttribute('color');
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (m.name === 'Cloud') m.color.set(sceneColors.pedestalTop);
        if (ao) m.vertexColors = true;
        m.needsUpdate = true;
      }
    });
    return copy;
  }, [scene]);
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
  useEffect(() => scenePartShown('cloud'), []);
  return <primitive object={model} position={[0, CLOUD_TOP_Y, 0]} />;
}

/** The cloud; `ref` gets the group for the landing dip. */
export const Cloud = forwardRef<THREE.Group>(function Cloud(_props, ref) {
  return (
    <group ref={ref}>
      {CLOUD_MODEL_AVAILABLE ? (
        <Suspense fallback={<CloudPedestal />}>
          <GltfCloud />
        </Suspense>
      ) : (
        <CloudPedestal />
      )}
    </group>
  );
});

let blobTexture: THREE.CanvasTexture | null = null;
/** A soft round blob (alpha falls off from the middle), drawn once. */
function getBlobTexture(): THREE.CanvasTexture {
  if (blobTexture) return blobTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  blobTexture = new THREE.CanvasTexture(canvas);
  return blobTexture;
}

/**
 * The cloud's soft oval shadow on the page. `drift` is the group that bobs (desktop only, off
 * under reduced motion): as it rises the blob shrinks and fades a little.
 */
/** Where the bottom of the bouquet stands on the cloud: a small soft blob on the flat top. */
export function FootShadow({ size, dragging }: { size: BouquetSize; dragging: boolean }) {
  const { width, depth } = sceneLighting.footShadow[size];
  const texture = useMemo(() => getBlobTexture(), []);
  return (
    <mesh
      position={[0, CLOUD_TOP_Y + 0.0015, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      scale={[width, depth, 1]}
      raycast={() => undefined}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={texture}
        color={sceneColors.contactShadow}
        transparent
        opacity={
          sceneLighting.footShadow.opacity + (dragging ? sceneLighting.footShadow.dragBoost : 0)
        }
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

export function GroundShadow({ drift }: { drift: RefObject<THREE.Object3D | null> }) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const { width, depth, opacity, shrink } = sceneLighting.groundShadow;
  const texture = useMemo(() => getBlobTexture(), []);
  useFrame(() => {
    const m = mesh.current;
    if (!m || !material.current) return;
    // 0 at rest, 1 at the top of the drift.
    const up = THREE.MathUtils.clamp((drift.current?.position.y ?? 0) / BOB.amplitude, -1, 1);
    const k = 1 - shrink * up;
    m.scale.set(width * k, depth * k, 1);
    material.current.opacity = opacity * (1 - shrink * 1.5 * up);
  });
  return (
    <mesh
      ref={mesh}
      position={[0, GROUND_Y, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      scale={[width, depth, 1]}
      raycast={() => undefined}
      renderOrder={-1}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        ref={material}
        map={texture}
        color={sceneColors.contactShadow}
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
