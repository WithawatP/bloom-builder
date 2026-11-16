'use client';

// Static props of the scene: the cloud pedestal and the ribbon, plus the colour tween shared by
// the procedural paper and ribbon (SPEC §6): changing the option tweens the material colour
// (300ms) and plays a small puff / spin (DESIGN.md §8).
import { sceneColors } from '@bloom-builder/shared';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { forwardRef, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { shade } from '@/components/ui/LowPolyFlower';

const pedestalPuff = new THREE.IcosahedronGeometry(1, 1);
const ribbonBand = new THREE.TorusGeometry(1, 0.1, 3, 9);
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
/** The pedestal is drawn at 70% of the M3 size, so the bouquet stays the hero. */
export const PEDESTAL_SCALE = 0.7;
/** Height of the top of the pedestal (after scaling): the bouquet floats above it. */
export const PEDESTAL_TOP_Y = 0.016;
/**
 * The scene lights are scaled up for three's physical light units (BuilderScene), which burns the
 * near-white cloud top to pure white; this brings it back to cream on screen.
 */
const PEDESTAL_TONE = 0.78;

/** The cloud the bouquet floats over (DESIGN.md §7). `ref` gets the group for the landing dip. */
export const CloudPedestal = forwardRef<THREE.Group>(function CloudPedestal(_props, ref) {
  const top = useMemo(() => shade(sceneColors.pedestalTop, PEDESTAL_TONE), []);
  const bottom = useMemo(() => shade(sceneColors.pedestalBottom, PEDESTAL_TONE), []);
  return (
    <group ref={ref} scale={PEDESTAL_SCALE}>
      {PUFFS.map(([x, y, z, r, flatten, tone], i) => (
        <mesh
          key={i}
          geometry={pedestalPuff}
          position={[x, y, z]}
          scale={[r, r * flatten * (tone === 'bottom' ? 1 : 1.6), r]}
        >
          <meshStandardMaterial
            color={tone === 'top' ? top : bottom}
            flatShading
            roughness={0.95}
          />
        </mesh>
      ))}
    </group>
  );
});

/** Tween material colours, re-rendering the demand-driven canvas on each step. */
export function useColorTween(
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

/** Ribbon: a band tied round the wrap at `y` (radius `radius`) with a bow at the front. */
export function Ribbon({
  color,
  reducedMotion,
  y,
  radius,
  bowScale = 1,
}: {
  color: string;
  reducedMotion: boolean;
  y: number;
  radius: number;
  bowScale?: number;
}) {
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
    <group position={[0, y, 0]}>
      <mesh geometry={ribbonBand} rotation={[Math.PI / 2, 0, 0]} scale={[radius, radius, 0.09]}>
        {material(0)}
      </mesh>
      <group ref={bow} position={[0, 0, radius + 0.006]} scale={bowScale}>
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
