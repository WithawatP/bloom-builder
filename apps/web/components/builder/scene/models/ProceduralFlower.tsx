'use client';

// Procedural low-poly flowers: placeholders until the Blender models exist (SPEC §6 "ระหว่างรอโมเดลจริง").
// Same conventions as the real models (SPEC §7): Y-up, origin at the bottom of the stem, head base
// at y = STEM_LENGTH, head 0.08–0.12 wide and at most HEAD_HEIGHT tall, leaves only just under the
// head, flat shading, one foliage green for every flower, < 2k tris.
import { sceneColors, seedPalette } from '@bloom-builder/shared';
import { useMemo } from 'react';
import * as THREE from 'three';
import { shade } from '@/components/ui/LowPolyFlower';
import { STEM_LENGTH } from '@/lib/builder/bouquet-layout';
import type { ProceduralVariant } from './registry';

// Geometries are shared by every instance (they never change); materials are per instance.
const geo = {
  stem: new THREE.CylinderGeometry(0.005, 0.006, STEM_LENGTH, 5, 1),
  leaf: (() => {
    const g = new THREE.ConeGeometry(0.018, 0.075, 4, 1);
    g.scale(1, 1, 0.25);
    g.translate(0, 0.0375, 0);
    return g;
  })(),
  icoHead: new THREE.IcosahedronGeometry(0.042, 0),
  petal: (() => {
    const g = new THREE.ConeGeometry(0.026, 0.05, 4, 1);
    g.scale(1, 1, 0.35);
    g.translate(0, 0.025, 0);
    return g;
  })(),
  tulipCup: new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.02, 0.006),
      new THREE.Vector2(0.032, 0.028),
      new THREE.Vector2(0.03, 0.055),
      new THREE.Vector2(0.022, 0.07),
    ],
    6,
  ),
  tulipTip: (() => {
    const g = new THREE.ConeGeometry(0.014, 0.03, 3, 1);
    g.translate(0, 0.015, 0);
    return g;
  })(),
  daisyPetal: (() => {
    const g = new THREE.BoxGeometry(0.009, 0.002, 0.042);
    g.translate(0, 0, 0.03);
    return g;
  })(),
  daisyCenter: new THREE.CylinderGeometry(0.013, 0.015, 0.008, 7),
  lilyPetal: (() => {
    const g = new THREE.ConeGeometry(0.014, 0.07, 4, 1);
    g.scale(1, 1, 0.3);
    g.translate(0, 0.035, 0);
    return g;
  })(),
  stamen: new THREE.CylinderGeometry(0.0015, 0.0015, 0.04, 3),
  floret: new THREE.IcosahedronGeometry(0.013, 0),
};

/** Even points on a sphere cap (golden spiral), for hydrangea florets. */
const FLORETS = Array.from({ length: 16 }, (_, i) => {
  const y = 1 - (i / 15) * 1.2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const a = i * 2.39996;
  return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(0.042);
});

/** Peony petal rings, outside in. */
const PEONY_RINGS = [
  { count: 8, tilt: 1.2, y: 0.008, scale: 1.05, offset: 0 },
  { count: 6, tilt: 0.75, y: 0.014, scale: 0.95, offset: 0.5 },
  { count: 5, tilt: 0.35, y: 0.02, scale: 0.75, offset: 0.25 },
];

/** Leaves stay within this distance under the head (SPEC §7). */
const LEAF_ZONE = 0.03;

const HYDRANGEA_SATURATION = 1.9;
const MAX_SATURATION = 0.58;

/** `hex` with its HSL saturation multiplied by `factor` (capped below DESIGN.md's 60%). */
export function saturate(hex: string, factor: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  c.setHSL(hsl.h, Math.min(MAX_SATURATION, hsl.s * factor), hsl.l, THREE.SRGBColorSpace);
  return `#${c.getHexString(THREE.SRGBColorSpace)}`;
}

/** Head scale per variant: ~0.08–0.12 wide and no taller than HEAD_HEIGHT (SPEC §7). */
const HEAD_SCALE: Record<ProceduralVariant, number> = {
  rose: 1.2,
  peony: 1,
  tulip: 1.05,
  daisy: 1.05,
  lily: 0.95,
  hydrangea: 0.95,
  generic: 1.3,
};

function Material({ color, side }: { color: string; side?: THREE.Side }) {
  return <meshStandardMaterial color={color} flatShading roughness={0.85} side={side} />;
}

function Head({ variant, color }: { variant: ProceduralVariant; color: string }) {
  const dark = shade(color, 0.86);
  const light = shade(color, 1.08);
  switch (variant) {
    case 'rose':
      return (
        <group>
          <mesh geometry={geo.icoHead} scale={[0.75, 0.85, 0.75]} position={[0, 0.03, 0]}>
            <Material color={dark} />
          </mesh>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh
              key={i}
              geometry={geo.petal}
              rotation={[0.55, (i / 5) * Math.PI * 2, 0, 'YXZ']}
              position={[0, 0.006, 0]}
            >
              <Material color={color} />
            </mesh>
          ))}
        </group>
      );
    case 'peony':
      // Three rings of cupped petals round a small bud — no big faceted core, whose dark facets
      // read as a face.
      return (
        <group>
          {PEONY_RINGS.map((ring, r) =>
            Array.from({ length: ring.count }, (_, i) => (
              <mesh
                key={`${r}-${i}`}
                geometry={geo.petal}
                rotation={[ring.tilt, ((i + ring.offset) / ring.count) * Math.PI * 2, 0, 'YXZ']}
                position={[0, ring.y, 0]}
                scale={ring.scale}
              >
                <Material color={r === 0 ? color : r === 1 ? light : shade(color, 1.04)} />
              </mesh>
            )),
          )}
          <mesh geometry={geo.icoHead} position={[0, 0.03, 0]} scale={0.32}>
            <Material color={light} />
          </mesh>
        </group>
      );
    case 'tulip':
      return (
        <group>
          <mesh geometry={geo.tulipCup}>
            <Material color={color} side={THREE.DoubleSide} />
          </mesh>
          {Array.from({ length: 3 }, (_, i) => (
            <mesh
              key={i}
              geometry={geo.tulipTip}
              position={[
                Math.cos((i / 3) * Math.PI * 2) * 0.016,
                0.064,
                Math.sin((i / 3) * Math.PI * 2) * 0.016,
              ]}
            >
              <Material color={dark} />
            </mesh>
          ))}
        </group>
      );
    case 'daisy':
      // Tilted towards the camera so the petal ring reads from the front.
      return (
        <group rotation={[1.05, 0, 0]} position={[0, 0.01, 0]}>
          {Array.from({ length: 12 }, (_, i) => (
            <mesh key={i} geometry={geo.daisyPetal} rotation={[0, (i / 12) * Math.PI * 2, 0]}>
              <Material color={i % 2 ? color : shade(color, 0.94)} />
            </mesh>
          ))}
          <mesh geometry={geo.daisyCenter} position={[0, 0.003, 0]}>
            <Material color={seedPalette.flowers.daisyCenter} />
          </mesh>
        </group>
      );
    case 'lily':
      return (
        <group>
          {Array.from({ length: 6 }, (_, i) => (
            <mesh
              key={i}
              geometry={geo.lilyPetal}
              rotation={[0.85, (i / 6) * Math.PI * 2, 0, 'YXZ']}
            >
              <Material color={i % 2 ? color : dark} />
            </mesh>
          ))}
          {Array.from({ length: 3 }, (_, i) => (
            <mesh
              key={i}
              geometry={geo.stamen}
              position={[0, 0.02, 0]}
              rotation={[0.3, (i / 3) * Math.PI * 2, 0, 'YXZ']}
            >
              <Material color={seedPalette.flowers.daisyCenter} />
            </mesh>
          ))}
        </group>
      );
    case 'hydrangea': {
      // The catalog blue is soft; under the warm scene light it washes out to grey, so the florets
      // get more saturation (still under DESIGN.md's 60% cap).
      const blue = saturate(color, HYDRANGEA_SATURATION);
      const tones = [shade(blue, 0.86), blue, shade(blue, 1.08)];
      return (
        <group position={[0, 0.03, 0]}>
          {FLORETS.map((p, i) => (
            <mesh key={i} geometry={geo.floret} position={p}>
              <Material color={tones[i % 3]!} />
            </mesh>
          ))}
        </group>
      );
    }
    case 'generic':
      return (
        <mesh geometry={geo.icoHead} position={[0, 0.03, 0]}>
          <Material color={color} />
        </mesh>
      );
  }
}

/** A whole flower: stem, two leaves and the head for `variant`, coloured by the catalog colour. */
export function ProceduralFlower({
  variant,
  color,
}: {
  variant: ProceduralVariant;
  color: string;
}) {
  // Two short leaves just under the head (within LEAF_ZONE), at fixed heights so every flower
  // reads as part of the same set. Lower on the stem they would poke through the paper; longer or
  // more open they read as thorns.
  const leaves = useMemo(
    () => [
      { y: STEM_LENGTH - LEAF_ZONE, rot: [0, 0, 0.6] as const, color: sceneColors.foliage },
      {
        y: STEM_LENGTH - LEAF_ZONE * 0.55,
        rot: [0, Math.PI, 0.55] as const,
        color: sceneColors.foliageLight,
      },
    ],
    [],
  );
  return (
    <group>
      <mesh geometry={geo.stem} position={[0, STEM_LENGTH / 2, 0]}>
        <Material color={sceneColors.foliageShadow} />
      </mesh>
      {leaves.map((leaf, i) => (
        <mesh
          key={i}
          geometry={geo.leaf}
          position={[0, leaf.y, 0]}
          rotation={[...leaf.rot]}
          scale={0.5}
        >
          <Material color={leaf.color} />
        </mesh>
      ))}
      <group position={[0, STEM_LENGTH, 0]} scale={HEAD_SCALE[variant]}>
        <Head variant={variant} color={color} />
      </group>
    </group>
  );
}
