'use client';

// The Blender paper + bow of a bouquet size (/models/wrap_<size>.glb, docs/SPEC.md §7). The model
// contract: Y-up, origin at the bottom of the bouquet, the units of lib/builder/bouquet-layout.ts,
// and three materials the scene recolours by name —
//   Paper      → the chosen paper colour
//   PaperInner → a shade of it (the inside of the sheets)
//   Ribbon     → the chosen ribbon colour
// An optional `Stems` material (stem ends deep in the open bottom) keeps its own colour.
// Vertex colours (COLOR_0) hold grey ambient occlusion that multiplies the material colour.
// Colour changes tween like the procedural wrap's (useColorTween, 300ms) with a small puff.
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { shade } from '@/components/ui/LowPolyFlower';
import { scenePartShown } from '@/lib/builder/scene-drawn';
import { AVAILABLE_WRAP_MODELS } from '../models/available-models';
import { cloneWithMaterials } from '../models/clone-model';
import { wrapModelUrl } from '../models/registry';
import { useColorTween } from '../Props';
import { PAPER_INNER_TONE } from './sheets';

// Fetch every wrap up front: the 3 ↔ 4 stem swap then shows the model, not the fallback.
for (const size of AVAILABLE_WRAP_MODELS) useGLTF.preload(wrapModelUrl(size));

export const WRAP_MATERIALS = ['Paper', 'PaperInner', 'Ribbon'] as const;
type WrapMaterial = (typeof WRAP_MATERIALS)[number];

function isWrapMaterial(name: string): name is WrapMaterial {
  return (WRAP_MATERIALS as readonly string[]).includes(name);
}

export function GltfWrap({
  url,
  paperColor,
  ribbonColor,
  reducedMotion,
}: {
  url: string;
  paperColor: string;
  ribbonColor: string;
  reducedMotion: boolean;
}) {
  const { scene } = useGLTF(url);
  const invalidate = useThree((s) => s.invalidate);
  const group = useRef<THREE.Group>(null);
  useEffect(() => scenePartShown('wrap'), []);

  // Own copy with own materials (never recolour the cached ones), indexed by role.
  const { model, slots } = useMemo(() => {
    const copy = cloneWithMaterials(scene);
    const found: { role: WrapMaterial; material: THREE.MeshStandardMaterial }[] = [];
    copy.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const ao = mesh.geometry.hasAttribute('color');
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (ao && !material.vertexColors) {
          material.vertexColors = true;
          material.needsUpdate = true;
        }
        if (material instanceof THREE.MeshStandardMaterial && isWrapMaterial(material.name)) {
          found.push({ role: material.name, material });
          // The paper takes the flowers' real-time shadow (the ribbon and stems do not).
          if (material.name !== 'Ribbon') mesh.receiveShadow = true;
        }
      }
    });
    return { model: copy, slots: found };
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

  const materials = useMemo(() => ({ current: slots.map((s) => s.material) }), [slots]);
  const colors = useMemo(
    () =>
      slots.map(({ role }) =>
        role === 'Paper'
          ? paperColor
          : role === 'PaperInner'
            ? shade(paperColor, PAPER_INNER_TONE)
            : ribbonColor,
      ),
    [slots, paperColor, ribbonColor],
  );
  useColorTween(materials, colors, reducedMotion, () => {
    if (!group.current || reducedMotion) return;
    // Puff up 1.03 and back (DESIGN.md §8), for the paper and the bow alike.
    gsap.fromTo(
      group.current.scale,
      { x: 1, y: 1, z: 1 },
      { x: 1.03, y: 1.03, z: 1.03, duration: 0.15, yoyo: true, repeat: 1, onUpdate: invalidate },
    );
  });

  return (
    <group ref={group}>
      <primitive object={model} />
    </group>
  );
}
