'use client';

// The 3D bouquet scene (DESIGN.md §7, SPEC §6). Loaded with next/dynamic (ssr: false) from
// SceneSlot. Mobile budget: dpr ≤ 2, render on demand, one shadow map (the bouquet only) and blob
// shadows, and the bouquet only drifts on desktop while someone is using the page (use-bob.ts).
import {
  type CatalogResponse,
  sceneColors,
  sceneLighting,
  seedPalette,
  themeMotion,
} from '@bloom-builder/shared';
import { Canvas, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { bouquetSize } from '@/lib/builder/slots';
import { useLayoutMode } from '@/lib/builder/use-layout-mode';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BouquetStems } from './BouquetStems';
import { CAMERA_FOV, type CameraMode, cameraModeFor } from './camera-config';
import { CameraRig, fitDistance } from './CameraRig';
import { Cloud, FootShadow, GroundShadow } from './CloudModel';
import { ContextLossWatcher } from './context-loss';
import {
  DEBUG_ENABLED,
  debugToneMapping,
  isLightTest,
  LightTestSpheres,
  SceneDebug,
  type ToneMappingName,
  toneMappingOf,
} from './SceneDebug';
import { BOUQUET_Y, SceneLights } from './SceneLights';
import { FlowerModelPrefetch } from './models/FlowerModelPrefetch';
import { SnapshotCapture } from './SnapshotCapture';
import { useBob } from './use-bob';
import { BouquetWrap } from './wrap/BouquetWrap';

function Bouquet({
  catalog,
  mode,
  reducedMotion,
  hidden,
}: {
  catalog: CatalogResponse;
  mode: CameraMode;
  reducedMotion: boolean;
  /** The light test (?lightTest=1, development only) shows test spheres instead. */
  hidden: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const paperId = useBuilderStore((s) => s.paperId);
  const ribbonId = useBuilderStore((s) => s.ribbonId);
  const size = useBuilderStore((s) => bouquetSize(s.stems.length));
  const shakeNonce = useBuilderUiStore((s) => s.shakeNonce);
  const drift = useRef<THREE.Group>(null);
  const bouquet = useRef<THREE.Group>(null);
  const pedestal = useRef<THREE.Group>(null);
  const [dragging, setDragging] = useState(false);
  useBob(drift, mode, reducedMotion);

  const flowersById = useMemo(
    () => new Map(catalog.flowers.map((flower) => [flower.id, flower])),
    [catalog.flowers],
  );
  const paperColor =
    catalog.papers.find((p) => p.id === paperId)?.colorHex ?? seedPalette.papers.cream;
  const ribbonColor =
    catalog.ribbons.find((r) => r.id === ribbonId)?.colorHex ?? seedPalette.ribbons.green;

  // Landing: the cloud dips to scaleY .97 and springs back (DESIGN.md §8), and the bouquet gives a
  // small squash-and-stretch bounce (M5.4 `bounce`). Neither under reduced motion.
  const onLand = useCallback(() => {
    if (!pedestal.current || reducedMotion) return;
    if (bouquet.current) {
      const { xz, y, stretchY } = themeMotion.bounceSquash;
      const seconds = themeMotion.durationMs.bounce / 1000;
      const scale = bouquet.current.scale;
      gsap.killTweensOf(scale);
      gsap
        .timeline({ onUpdate: invalidate })
        .to(scale, { x: xz, y, z: xz, duration: seconds * 0.25, ease: 'power2.out' })
        .to(scale, { x: 1, y: stretchY, z: 1, duration: seconds * 0.3, ease: 'power2.inOut' })
        .to(scale, { y: 1, duration: seconds * 0.45, ease: 'elastic.out(1, 0.55)' });
    }
    gsap.fromTo(
      pedestal.current.scale,
      { y: pedestal.current.scale.x },
      {
        y: pedestal.current.scale.x * 0.97,
        duration: 0.1,
        yoyo: true,
        repeat: 1,
        ease: 'power1.out',
        onUpdate: invalidate,
      },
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
      {/* The cloud and the bouquet standing on it drift together (desktop only, use-bob.ts). */}
      <group ref={drift}>
        <Cloud ref={pedestal} />
        <group position={[0, BOUQUET_Y, 0]} visible={!hidden}>
          <group ref={bouquet}>
            <BouquetWrap
              size={size}
              paperColor={paperColor}
              ribbonColor={ribbonColor}
              reducedMotion={reducedMotion}
            />
            <BouquetStems
              flowersById={flowersById}
              reducedMotion={reducedMotion}
              onLand={onLand}
              onDragChange={setDragging}
            />
          </group>
        </group>
        {/* Soft blob where the bottom of the bouquet stands on the cloud. */}
        <FootShadow size={size} dragging={dragging} />
      </group>
      {/* The cloud's oval shadow on the page: it shrinks and fades as the set drifts up. */}
      <GroundShadow drift={drift} />
    </>
  );
}

export default function BuilderScene({
  catalog,
  label,
  onContextLost,
}: {
  catalog: CatalogResponse;
  /** Accessible name of the canvas. */
  label: string;
  /** The WebGL context was lost for good: mount a new scene (context-loss.tsx). */
  onContextLost: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const mode: CameraMode = cameraModeFor(useLayoutMode());
  const selectStem = useBuilderUiStore((s) => s.selectStem);
  const [lightTest] = useState(isLightTest);
  const [toneMapping] = useState(
    () => debugToneMapping() ?? (sceneLighting.toneMapping satisfies ToneMappingName),
  );
  return (
    <Canvas
      aria-label={label}
      role="img"
      dpr={[1, 2]}
      frameloop="demand"
      shadows={{ type: THREE.PCFShadowMap }}
      gl={{
        antialias: true,
        powerPreference: 'default',
        toneMapping: toneMappingOf(toneMapping),
        toneMappingExposure: sceneLighting.exposure,
      }}
      camera={{ fov: CAMERA_FOV, near: 0.05, far: 20, position: [0, 0.4, fitDistance(1)] }}
      onCreated={({ gl }) => gl.setClearColor(sceneColors.clear)}
      onPointerMissed={() => selectStem(null)}
      style={{ touchAction: 'none' }}
    >
      <SceneLights mode={mode} />
      <CameraRig mode={mode} reducedMotion={reducedMotion} />
      <Bouquet catalog={catalog} mode={mode} reducedMotion={reducedMotion} hidden={lightTest} />
      <SnapshotCapture />
      <FlowerModelPrefetch />
      <ContextLossWatcher onLost={onContextLost} />
      {lightTest && <LightTestSpheres />}
      {DEBUG_ENABLED && <SceneDebug />}
    </Canvas>
  );
}
