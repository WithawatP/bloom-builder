'use client';

// The 3D bouquet scene (DESIGN.md §7, SPEC §6). Loaded with next/dynamic (ssr: false) from
// SceneSlot. Mobile budget: dpr ≤ 2, render on demand, no shadow maps — only drei ContactShadows.
import {
  type CatalogResponse,
  sceneColors,
  sceneLighting,
  seedPalette,
} from '@bloom-builder/shared';
import { ContactShadows } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BouquetStems } from './BouquetStems';
import { CAMERA_FOV, CameraRig, fitDistance } from './CameraRig';
import { CloudPedestal, Ribbon, WrapPaper } from './Props';

const LIGHT_UNIT_SCALE = 2.4;

function Bouquet({ catalog, reducedMotion }: { catalog: CatalogResponse; reducedMotion: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const paperId = useBuilderStore((s) => s.paperId);
  const ribbonId = useBuilderStore((s) => s.ribbonId);
  const shakeNonce = useBuilderUiStore((s) => s.shakeNonce);
  const bouquet = useRef<THREE.Group>(null);
  const pedestal = useRef<THREE.Group>(null);
  const [dragging, setDragging] = useState(false);

  const flowersById = useMemo(
    () => new Map(catalog.flowers.map((flower) => [flower.id, flower])),
    [catalog.flowers],
  );
  const paperColor =
    catalog.papers.find((p) => p.id === paperId)?.colorHex ?? seedPalette.papers.cream;
  const ribbonColor =
    catalog.ribbons.find((r) => r.id === ribbonId)?.colorHex ?? seedPalette.ribbons.olive;

  // Landing: the cloud dips to scaleY .97 and springs back (DESIGN.md §8).
  const onLand = useCallback(() => {
    if (!pedestal.current || reducedMotion) return;
    gsap.fromTo(
      pedestal.current.scale,
      { y: 1 },
      { y: 0.97, duration: 0.1, yoyo: true, repeat: 1, ease: 'power1.out', onUpdate: invalidate },
    );
  }, [invalidate, reducedMotion]);

  // Bouquet full: a short wobble of the whole bouquet (SPEC §6), none under reduced motion.
  useEffect(() => {
    if (shakeNonce === 0 || reducedMotion || !bouquet.current) return;
    const tween = gsap.fromTo(
      bouquet.current.rotation,
      { z: 0 },
      {
        keyframes: { z: [0.05, -0.05, 0.03, 0] },
        duration: 0.4,
        ease: 'power1.inOut',
        onUpdate: invalidate,
      },
    );
    return () => {
      tween.kill();
    };
  }, [shakeNonce, reducedMotion, invalidate]);

  return (
    <>
      <group ref={bouquet}>
        <WrapPaper color={paperColor} reducedMotion={reducedMotion} />
        <Ribbon color={ribbonColor} reducedMotion={reducedMotion} />
        <BouquetStems
          flowersById={flowersById}
          reducedMotion={reducedMotion}
          onLand={onLand}
          onDragChange={setDragging}
        />
      </group>
      <CloudPedestal ref={pedestal} />
      <ContactShadows
        position={[0, -0.075, 0]}
        scale={0.9}
        far={0.45}
        resolution={256}
        blur={sceneLighting.contactShadowBlur}
        opacity={sceneLighting.contactShadowOpacity + (dragging ? 0.08 : 0)}
        color={sceneColors.contactShadow}
      />
    </>
  );
}

export default function BuilderScene({
  catalog,
  label,
}: {
  catalog: CatalogResponse;
  /** Accessible name of the canvas. */
  label: string;
}) {
  const reducedMotion = useReducedMotion();
  const selectStem = useBuilderUiStore((s) => s.selectStem);
  return (
    <Canvas
      aria-label={label}
      role="img"
      dpr={[1, 2]}
      frameloop="demand"
      flat
      gl={{ antialias: true, powerPreference: 'default' }}
      camera={{ fov: CAMERA_FOV, near: 0.05, far: 20, position: [0, 0.4, fitDistance(1)] }}
      onCreated={({ gl }) => gl.setClearColor(sceneColors.clear)}
      onPointerMissed={() => selectStem(null)}
      style={{ touchAction: 'none' }}
    >
      {/* DESIGN.md §7 intensities were tuned in three's legacy light units; three.js uses
          physically based units since r155 (≈ ×π darker). LIGHT_UNIT_SCALE restores the look
          (a little under π so the cream pedestal does not clip to white). */}
      <hemisphereLight
        args={[
          sceneColors.hemisphereSky,
          sceneColors.hemisphereGround,
          sceneLighting.hemisphereIntensity * LIGHT_UNIT_SCALE,
        ]}
      />
      <directionalLight
        position={[-1.2, 2, 1.4]}
        color={sceneColors.directional}
        intensity={sceneLighting.directionalIntensity * LIGHT_UNIT_SCALE}
      />
      <CameraRig reducedMotion={reducedMotion} />
      <Bouquet catalog={catalog} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
