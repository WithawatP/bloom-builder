'use client';

// Static props of the bouquet: the cloud pedestal, the wrapping paper cone and the ribbon. Paper
// and ribbon are procedural (SPEC §6): changing the option tweens the material colour (300ms) and
// plays a small puff / spin (DESIGN.md §8).
import { sceneColors } from '@bloom-builder/shared';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { forwardRef, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { shade } from '@/components/ui/LowPolyFlower';

/** Paper cone: narrow end resting on the pedestal, mouth at the bouquet zone (scene units). */
export const PAPER = { bottomY: 0.03, height: 0.27, bottomRadius: 0.05, topRadius: 0.15 } as const;
const RIBBON_Y = 0.08;
/** Folded paper flaps round the mouth of the cone (radians round Y). */
const FLAP_ANGLES = [0.3, 1.25, 2.2, 3.3, 4.3, 5.3];

const pedestalPuff = new THREE.IcosahedronGeometry(1, 1);
const paperCone = new THREE.CylinderGeometry(
  PAPER.topRadius,
  PAPER.bottomRadius,
  PAPER.height,
  7,
  1,
  true,
);
const paperFlap = (() => {
  const g = new THREE.ConeGeometry(0.05, 0.09, 3, 1);
  g.scale(1, 1, 0.12);
  g.translate(0, 0.045, 0);
  return g;
})();
const stemStub = new THREE.CylinderGeometry(0.005, 0.005, 0.07, 5);
const ribbonBand = new THREE.TorusGeometry(1, 0.1, 3, 7);
const bowLoop = (() => {
  const g = new THREE.ConeGeometry(0.03, 0.06, 4, 1);
  g.scale(1, 1, 0.45);
  g.rotateZ(Math.PI / 2);
  g.translate(-0.03, 0, 0);
  return g;
})();
const bowTail = (() => {
  const g = new THREE.BoxGeometry(0.014, 0.045, 0.003);
  g.translate(0, -0.0225, 0);
  return g;
})();
const bowKnot = new THREE.IcosahedronGeometry(0.013, 0);

/** Puffs that make up the pedestal: [x, y, z, radius, flatten, colour]. */
const PUFFS: [number, number, number, number, number, 'top' | 'bottom'][] = [
  [0, -0.05, 0, 0.27, 0.12, 'bottom'],
  [0, -0.024, 0, 0.23, 0.11, 'top'],
  [-0.15, -0.03, 0.05, 0.11, 0.3, 'top'],
  [0.15, -0.03, 0.04, 0.11, 0.3, 'top'],
  [0.04, -0.032, 0.15, 0.1, 0.3, 'top'],
  [-0.06, -0.032, -0.14, 0.1, 0.3, 'top'],
];

/** The cloud the bouquet stands on (DESIGN.md §7). `squashRef` gets the group for the landing dip. */
export const CloudPedestal = forwardRef<THREE.Group>(function CloudPedestal(_props, ref) {
  return (
    <group ref={ref}>
      {PUFFS.map(([x, y, z, r, flatten, tone], i) => (
        <mesh
          key={i}
          geometry={pedestalPuff}
          position={[x, y, z]}
          scale={[r, r * flatten * (tone === 'bottom' ? 1 : 1.6), r]}
        >
          <meshStandardMaterial
            color={tone === 'top' ? sceneColors.pedestalTop : sceneColors.pedestalBottom}
            flatShading
            roughness={0.95}
          />
        </mesh>
      ))}
    </group>
  );
});

/** Tween a material colour, re-rendering the demand-driven canvas on each step. */
function useColorTween(
  materials: React.RefObject<(THREE.MeshStandardMaterial | null)[]>,
  colors: string[],
  reducedMotion: boolean,
  onChange?: () => void,
) {
  const invalidate = useThree((s) => s.invalidate);
  const first = useRef(true);
  const key = colors.join(',');
  useEffect(() => {
    // Slots stay index-aligned with `colors` (a missing material is just skipped).
    const slots = materials.current ?? [];
    const next = key.split(',');
    if (first.current || reducedMotion) {
      slots.forEach((m, i) => m?.color.set(next[i] ?? '#ffffff'));
      first.current = false;
      invalidate();
      return;
    }
    const tweens = slots.flatMap((m, i) => {
      if (!m) return [];
      const to = new THREE.Color(next[i] ?? '#ffffff');
      return [
        gsap.to(m.color, {
          r: to.r,
          g: to.g,
          b: to.b,
          duration: 0.3,
          ease: 'power1.out',
          onUpdate: invalidate,
        }),
      ];
    });
    onChange?.();
    return () => tweens.forEach((t) => t.kill());
    // `onChange` is a fresh closure each render; only the colours should retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reducedMotion, invalidate, materials]);
}

/** Wrapping paper: an open 7-sided cone with folded flaps, inside one shade darker. */
export function WrapPaper({ color, reducedMotion }: { color: string; reducedMotion: boolean }) {
  const group = useRef<THREE.Group>(null);
  const materials = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const invalidate = useThree((s) => s.invalidate);
  // One colour per material slot: outer, inner, then each flap.
  const colors = useMemo(
    () => [
      color,
      shade(color, 0.82),
      ...FLAP_ANGLES.map((_, i) => (i % 2 ? color : shade(color, 0.93))),
    ],
    [color],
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

  const centreY = PAPER.bottomY + PAPER.height / 2;
  return (
    <group ref={group}>
      {/* Stem ends showing under the cone. */}
      {[-0.018, 0, 0.018].map((x, i) => (
        <mesh key={i} geometry={stemStub} position={[x, 0.035, 0.01 * i]}>
          <meshStandardMaterial color={sceneColors.foliageShadow} flatShading />
        </mesh>
      ))}
      <mesh geometry={paperCone} position={[0, centreY, 0]}>
        <meshStandardMaterial
          ref={(m) => {
            materials.current[0] = m;
          }}
          flatShading
          roughness={0.9}
          side={THREE.FrontSide}
        />
      </mesh>
      <mesh geometry={paperCone} position={[0, centreY, 0]}>
        <meshStandardMaterial
          ref={(m) => {
            materials.current[1] = m;
          }}
          flatShading
          roughness={0.9}
          side={THREE.BackSide}
        />
      </mesh>
      {FLAP_ANGLES.map((angle, i) => (
        <mesh
          key={i}
          geometry={paperFlap}
          position={[
            Math.sin(angle) * PAPER.topRadius * 0.95,
            PAPER.bottomY + PAPER.height - 0.02,
            Math.cos(angle) * PAPER.topRadius * 0.95,
          ]}
          rotation={[0.5, angle, 0, 'YXZ']}
          scale={i % 2 ? 0.85 : 1}
        >
          <meshStandardMaterial
            ref={(m) => {
              materials.current[2 + i] = m;
            }}
            flatShading
            roughness={0.9}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Ribbon: a band round the narrow end of the cone with a bow at the front. */
export function Ribbon({ color, reducedMotion }: { color: string; reducedMotion: boolean }) {
  const bow = useRef<THREE.Group>(null);
  const materials = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const invalidate = useThree((s) => s.invalidate);
  // One colour per material slot: band, two loops, two tails, knot.
  const colors = useMemo(() => {
    const loop = shade(color, 0.85);
    return [color, loop, loop, color, color, shade(color, 0.72)];
  }, [color]);

  useColorTween(materials, colors, reducedMotion, () => {
    if (!bow.current) return;
    // A small spin of the bow (SPEC §6 "โบว์หมุน").
    gsap.fromTo(
      bow.current.rotation,
      { z: 0 },
      { z: Math.PI * 2, duration: 0.45, ease: 'power2.out', onUpdate: invalidate },
    );
  });

  const radius =
    PAPER.bottomRadius +
    ((RIBBON_Y - PAPER.bottomY) / PAPER.height) * (PAPER.topRadius - PAPER.bottomRadius);
  const material = (i: number) => (
    <meshStandardMaterial
      ref={(m) => {
        materials.current[i] = m;
      }}
      flatShading
      roughness={0.8}
    />
  );
  return (
    <group position={[0, RIBBON_Y, 0]}>
      <mesh
        geometry={ribbonBand}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[radius + 0.004, radius + 0.004, 0.09]}
      >
        {material(0)}
      </mesh>
      <group ref={bow} position={[0, 0, radius + 0.008]}>
        <mesh geometry={bowLoop} rotation={[0, 0, -0.25]}>
          {material(1)}
        </mesh>
        <mesh geometry={bowLoop} rotation={[0, Math.PI, 0.25]}>
          {material(2)}
        </mesh>
        <mesh geometry={bowTail} position={[-0.006, -0.005, 0]} rotation={[0, 0, -0.35]}>
          {material(3)}
        </mesh>
        <mesh geometry={bowTail} position={[0.006, -0.005, 0]} rotation={[0, 0, 0.35]}>
          {material(4)}
        </mesh>
        <mesh geometry={bowKnot}>{material(5)}</mesh>
      </group>
    </group>
  );
}
