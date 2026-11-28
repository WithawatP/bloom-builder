'use client';

// The stand-in flower: shown while a flower's Blender model loads (it flies in before the .glb
// arrived) and for a modelKey with no model at all (an admin may type a new one). Since M6.5 every
// flower in the shop has a model, so there is one generic shape — a faceted ball on a stem, in the
// catalog colour — instead of a placeholder per kind. Same conventions as the real models
// (SPEC §7): Y-up, origin at the bottom of the stem, head base at y = STEM_LENGTH, head within the
// HEAD_RADIUS sphere and HEAD_HEIGHT tall, flat shading, the shared foliage greens.
import { sceneColors } from '@bloom-builder/shared';
import * as THREE from 'three';
import { HEAD_HEIGHT, HEAD_RADIUS, LEAF_ZONE, STEM_LENGTH } from '@/lib/builder/bouquet-layout';

/** Head radius: 90% of the widest a head may be, never taller than HEAD_HEIGHT. */
export const GENERIC_HEAD_RADIUS = Math.min(0.9 * HEAD_RADIUS, HEAD_HEIGHT / 2);
/** The head sits at the centre of the guide sphere (HEAD_HEIGHT / 2 over the head base). */
export const GENERIC_HEAD_Y = STEM_LENGTH + HEAD_HEIGHT / 2;

// Shared by every instance (they never change); materials are per instance.
const geo = {
  // Up into the head, so the stem meets it (the guide sphere starts above the head base).
  stem: new THREE.CylinderGeometry(0.005, 0.006, GENERIC_HEAD_Y, 5, 1),
  leaf: (() => {
    const g = new THREE.ConeGeometry(0.018, 0.075, 4, 1);
    g.scale(1, 1, 0.25);
    g.translate(0, 0.0375, 0);
    return g;
  })(),
  head: new THREE.IcosahedronGeometry(GENERIC_HEAD_RADIUS, 0),
};

// Two short leaves just under the head (within LEAF_ZONE): lower on the stem they would poke
// through the paper.
const LEAVES = [
  { y: STEM_LENGTH - LEAF_ZONE, rot: [0, 0, 0.6] as const, color: sceneColors.foliage },
  {
    y: STEM_LENGTH - LEAF_ZONE * 0.55,
    rot: [0, Math.PI, 0.55] as const,
    color: sceneColors.foliageLight,
  },
];

function Material({ color }: { color: string }) {
  return <meshStandardMaterial color={color} flatShading roughness={0.85} />;
}

/** A whole stand-in flower: stem, two leaves and a faceted head in the catalog colour. */
export function ProceduralFlower({ color }: { color: string }) {
  return (
    <group>
      <mesh geometry={geo.stem} position={[0, GENERIC_HEAD_Y / 2, 0]} castShadow receiveShadow>
        <Material color={sceneColors.foliageShadow} />
      </mesh>
      {LEAVES.map((leaf, i) => (
        <mesh
          key={i}
          geometry={geo.leaf}
          position={[0, leaf.y, 0]}
          rotation={[...leaf.rot]}
          scale={0.5}
          castShadow
          receiveShadow
        >
          <Material color={leaf.color} />
        </mesh>
      ))}
      <mesh geometry={geo.head} position={[0, GENERIC_HEAD_Y, 0]} castShadow receiveShadow>
        <Material color={color} />
      </mesh>
    </group>
  );
}
