'use client';

// The wrapping of the bouquet (docs/SPEC.md §6 "รูปทรงช่อ"). The Blender model of the size
// (/models/wrap_<size>.glb, WrapModel.tsx) when it exists, otherwise this procedural, flat-shaded
// fallback:
// - large (4–6 stems): three overlapping sheets, a V in front and an M behind, pinched at the
//   neck with the bow tied there and a closed paper tail below it;
// - small (1–3 stems): one sheet rolled into a narrow cone with a slanted mouth, bow near the
//   bottom.
// Each sheet has an opaque outside (paper colour) and inside (a shade darker); a low dome of
// foliage under the mouth hides the inside of the cone from above and behind. Switching size
// squashes the wrap, swaps it and springs back.
import { sceneColors } from '@bloom-builder/shared';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { shade } from '@/components/ui/LowPolyFlower';
import { innerRadiusAt, mouthLowY } from '@/lib/builder/bouquet-layout';
import type { BouquetSize } from '@/lib/builder/slots';
import { resolveWrapModel } from '../models/registry';
import { Ribbon, useColorTween } from '../Props';
import { paperSheetGeometry } from './geometry';
import { PAPER_INNER_TONE, WRAPS } from './sheets';
import { GltfWrap } from './WrapModel';

const bedGeometry = new THREE.IcosahedronGeometry(1, 1);
/** Closes the bottom of the tail (unit radius, facing down). */
const tailCap = (() => {
  const g = new THREE.CircleGeometry(1, 10);
  g.rotateX(Math.PI / 2);
  return g;
})();

function Paper({
  size,
  color,
  reducedMotion,
}: {
  size: BouquetSize;
  color: string;
  reducedMotion: boolean;
}) {
  const wrap = WRAPS[size];
  const group = useRef<THREE.Group>(null);
  const materials = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const invalidate = useThree((s) => s.invalidate);
  const geometries = useMemo(
    () => wrap.sheets.map((sheet) => paperSheetGeometry(wrap.cone, sheet)),
    [wrap],
  );
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
  // Two material slots per sheet: outside, inside.
  const colors = useMemo(
    () => [
      ...wrap.sheets.flatMap((sheet) => [shade(color, sheet.tone), shade(color, PAPER_INNER_TONE)]),
      // The cap under the tail.
      shade(color, PAPER_INNER_TONE),
    ],
    [wrap, color],
  );
  useColorTween(materials, colors, reducedMotion, () => {
    if (!group.current) return;
    // Puff up 1.03 and back (DESIGN.md §8).
    gsap.fromTo(
      group.current.scale,
      { x: 1, y: 1, z: 1 },
      { x: 1.03, y: 1.03, z: 1.03, duration: 0.15, yoyo: true, repeat: 1, onUpdate: invalidate },
    );
  });

  const { cone } = wrap;
  // Under the bottom of the front V, so it never shows above the edge.
  const bedY = mouthLowY(cone) - 0.035;
  const bedRx = innerRadiusAt(cone, bedY, Math.PI / 2) * 0.96;
  const bedRz = innerRadiusAt(cone, bedY, 0) * 0.96;
  return (
    <group ref={group}>
      {geometries.map((geometry, i) => (
        <group key={i}>
          <mesh geometry={geometry}>
            <meshStandardMaterial
              ref={(m) => {
                materials.current[i * 2] = m;
              }}
              flatShading
              roughness={0.9}
              side={THREE.FrontSide}
            />
          </mesh>
          <mesh geometry={geometry}>
            <meshStandardMaterial
              ref={(m) => {
                materials.current[i * 2 + 1] = m;
              }}
              flatShading
              roughness={0.9}
              side={THREE.BackSide}
            />
          </mesh>
        </group>
      ))}
      <mesh geometry={bedGeometry} position={[0, bedY, 0]} scale={[bedRx, 0.03, bedRz]}>
        <meshStandardMaterial color={sceneColors.foliageShadow} flatShading roughness={0.9} />
      </mesh>
      {size === 'large' && (
        <mesh
          geometry={tailCap}
          position={[0, cone.bottomY, 0]}
          scale={cone.bottomRadius + Math.max(...wrap.sheets.map((s) => s.inset))}
        >
          <meshStandardMaterial
            ref={(m) => {
              materials.current[wrap.sheets.length * 2] = m;
            }}
            flatShading
            roughness={0.9}
          />
        </mesh>
      )}
    </group>
  );
}

export function BouquetWrap({
  size,
  paperColor,
  ribbonColor,
  reducedMotion,
}: {
  size: BouquetSize;
  paperColor: string;
  ribbonColor: string;
  reducedMotion: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const [shown, setShown] = useState(size);
  const shownRef = useRef(size);

  // Size change: squash, swap the wrap at the bottom of the squash, spring back.
  useEffect(() => {
    const show = (next: BouquetSize) => {
      shownRef.current = next;
      setShown(next);
    };
    if (size === shownRef.current) return;
    const node = group.current;
    if (reducedMotion || !node) {
      show(size);
      return;
    }
    const timeline = gsap
      .timeline({ onUpdate: invalidate })
      .to(node.scale, { x: 1.06, y: 0.9, z: 1.06, duration: 0.15, ease: 'power2.in' })
      .call(() => show(size))
      .to(node.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(2)' });
    return () => {
      timeline.kill();
      node.scale.set(1, 1, 1);
    };
  }, [size, reducedMotion, invalidate]);

  const { cone, sheets } = WRAPS[shown];
  const outerInset = Math.max(...sheets.map((s) => s.inset + s.spiral));
  const ribbonRadius = innerRadiusAt(cone, cone.neckY, 0) + outerInset + 0.004;
  const procedural = (
    <>
      <Paper key={shown} size={shown} color={paperColor} reducedMotion={reducedMotion} />
      <Ribbon
        key={`ribbon-${shown}`}
        color={ribbonColor}
        reducedMotion={reducedMotion}
        y={cone.neckY}
        radius={ribbonRadius}
        bowScale={shown === 'large' ? 1 : 0.75}
      />
    </>
  );
  const source = resolveWrapModel(shown);
  return (
    <group ref={group}>
      {source.kind === 'gltf' ? (
        // The procedural wrap stands in while the model loads.
        <Suspense fallback={procedural}>
          <GltfWrap
            key={shown}
            url={source.url}
            paperColor={paperColor}
            ribbonColor={ribbonColor}
            reducedMotion={reducedMotion}
          />
        </Suspense>
      ) : (
        procedural
      )}
    </group>
  );
}
