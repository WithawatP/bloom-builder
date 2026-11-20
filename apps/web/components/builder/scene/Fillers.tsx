'use client';

// Filler greenery round the flowers (docs/SPEC.md §6, M6.4): eucalyptus, fern and dusty miller
// sprigs placed by lib/builder/fillers.ts. Decoration only — not stems, not priced, not in state —
// so the sprigs never take pointer events (raycasting is off): taps and drags go to the stems
// and the empty-slot targets behind them.
//
// Model contract (/models/filler_<kind>.glb, assets/blender/scripts/build_filler.py): origin at
// the bottom of the stem, axis +Y, FILLER_LENGTH long, materials Leaf and Stem in fixed colours
// (sceneColors.filler), COLOR_0 = baked AO. Instances share the cached geometry and materials
// (nothing is recoloured per sprig). A kind without a file, or still loading, gets a simple
// procedural sprig.
import { sceneColors } from '@bloom-builder/shared';
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  FILLER_LEAF_START,
  FILLER_LENGTH,
  FILLER_RADIUS,
  floorY,
} from '@/lib/builder/bouquet-layout';
import type { FillerKind, FillerPlacement } from '@/lib/builder/fillers';
import type { SlotIndex } from '@/lib/builder/slots';
import { AVAILABLE_FILLER_MODELS } from './models/available-models';
import { fillerModelUrl } from './models/registry';

for (const kind of AVAILABLE_FILLER_MODELS) useGLTF.preload(fillerModelUrl(kind));

const UP = new THREE.Vector3(0, 1, 0);
/** A drop target (empty slot) under a dragged stem grows its greenery a little. */
const HOVER_SCALE = 1.08;
const noRaycast = () => undefined;

/** Fixed colour of a filler material, by its name in the model. */
function fillerColor(kind: FillerKind, materialName: string): string | null {
  const colors = sceneColors.filler[kind];
  if (materialName === 'Leaf') return colors.leaf;
  if (materialName === 'Stem') return colors.stem;
  return null;
}

/** Prepared once per loaded file: token colours, AO on, no raycasting. */
const prepared = new WeakSet<THREE.Object3D>();

function GltfFiller({ kind }: { kind: FillerKind }) {
  const { scene } = useGLTF(fillerModelUrl(kind));
  const model = useMemo(() => {
    if (!prepared.has(scene)) {
      prepared.add(scene);
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        const ao = mesh.geometry.hasAttribute('color');
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;
          const color = fillerColor(kind, m.name);
          if (color) m.color.set(color);
          if (ao && !m.vertexColors) {
            m.vertexColors = true;
            m.needsUpdate = true;
          }
        }
      });
    }
    // Shares geometry and materials with the cache: the colours never change per sprig.
    const copy = scene.clone(true);
    copy.traverse((node) => {
      node.raycast = noRaycast;
      // The bouquet's real-time shadow: greenery casts and receives.
      node.castShadow = true;
      node.receiveShadow = true;
    });
    return copy;
  }, [scene, kind]);
  return <primitive object={model} />;
}

const fallbackLeaf = (() => {
  const g = new THREE.ConeGeometry(
    FILLER_RADIUS * 0.6,
    FILLER_LENGTH * (1 - FILLER_LEAF_START) * 0.7,
    4,
    1,
  );
  g.scale(1, 1, 0.25);
  g.translate(0, (FILLER_LENGTH * (1 - FILLER_LEAF_START) * 0.7) / 2, 0);
  return g;
})();
const fallbackStem = (() => {
  const g = new THREE.CylinderGeometry(0.0012, 0.0018, FILLER_LENGTH, 4, 1);
  g.translate(0, FILLER_LENGTH / 2, 0);
  return g;
})();

/** Placeholder sprig: a stem and three leaves up its top half, in the kind's colours. */
function ProceduralFiller({ kind }: { kind: FillerKind }) {
  const colors = sceneColors.filler[kind];
  return (
    <group>
      <mesh geometry={fallbackStem} raycast={noRaycast} castShadow receiveShadow>
        <meshStandardMaterial color={colors.stem} flatShading roughness={0.9} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          geometry={fallbackLeaf}
          position={[0, FILLER_LENGTH * (FILLER_LEAF_START + i * 0.17), 0]}
          rotation={[0.5, (i * Math.PI * 2) / 3, 0, 'YXZ']}
          raycast={noRaycast}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={colors.leaf} flatShading roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** The stem below a sprig's model, down to just under the floor of the cone: no stem ends float. */
const stemExtension = (() => {
  const g = new THREE.CylinderGeometry(0.0013, 0.0017, 1, 5, 1);
  g.translate(0, -0.5, 0); // top at the origin, 1 long downwards
  return g;
})();
/** How far the extension reaches into the floor, and up into the model's own stem. */
const FLOOR_SINK = 0.004;
const STEM_OVERLAP = 0.006;

function Sprig({
  placement,
  hovered,
  reducedMotion,
}: {
  placement: FillerPlacement;
  hovered: boolean;
  reducedMotion: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const { bottom, direction, spin, scale } = placement.pose;
  const quaternion = useMemo(
    () =>
      new THREE.Quaternion()
        .setFromUnitVectors(UP, new THREE.Vector3(direction.x, direction.y, direction.z))
        .multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin)),
    [direction.x, direction.y, direction.z, spin],
  );
  const size = scale * (hovered ? HOVER_SCALE : 1);

  // Pop in (springy) when it appears, at once under reduced motion.
  const popped = useRef(false);
  useLayoutEffect(() => {
    const node = group.current;
    if (!node) return;
    if (popped.current || reducedMotion) {
      node.scale.setScalar(size);
      invalidate();
      return;
    }
    popped.current = true;
    const tween = gsap.fromTo(
      node.scale,
      { x: 0.01, y: 0.01, z: 0.01 },
      { x: size, y: size, z: size, duration: 0.35, ease: 'back.out(1.6)', onUpdate: invalidate },
    );
    return () => {
      tween.kill();
      node.scale.setScalar(size);
    };
  }, [size, reducedMotion, invalidate]);

  // World length from the model's base down the axis to just under the floor, in the sprig's own
  // (scaled) units.
  const reach = (bottom.y - (floorY(placement.size) - FLOOR_SINK)) / Math.max(direction.y, 0.2);
  const extension = reach > 0 ? reach / scale + STEM_OVERLAP : 0;
  const fallback = <ProceduralFiller kind={placement.kind} />;
  return (
    <group ref={group} position={[bottom.x, bottom.y, bottom.z]} quaternion={quaternion}>
      {extension > 0 && (
        <mesh
          geometry={stemExtension}
          position={[0, STEM_OVERLAP, 0]}
          scale={[1, extension, 1]}
          raycast={noRaycast}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={sceneColors.filler[placement.kind].stem}
            flatShading
            roughness={0.9}
          />
        </mesh>
      )}
      {AVAILABLE_FILLER_MODELS.has(placement.kind) ? (
        <Suspense fallback={fallback}>
          <GltfFiller kind={placement.kind} />
        </Suspense>
      ) : (
        fallback
      )}
    </group>
  );
}

export function Fillers({
  placements,
  hoveredSlot,
  reducedMotion,
}: {
  placements: readonly FillerPlacement[];
  /** Empty slot under a dragged stem: its sprigs grow a little. */
  hoveredSlot: SlotIndex | null;
  reducedMotion: boolean;
}) {
  return (
    <>
      {placements.map((p) => (
        <Sprig
          key={p.key}
          placement={p}
          hovered={p.slot !== null && p.slot === hoveredSlot}
          reducedMotion={reducedMotion}
        />
      ))}
    </>
  );
}
