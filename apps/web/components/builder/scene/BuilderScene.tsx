'use client';

// The 3D bouquet scene (DESIGN.md §7, SPEC §6). Loaded with next/dynamic (ssr: false) from
// SceneSlot. Mobile budget: dpr ≤ 2, render on demand, no shadow maps — only drei ContactShadows,
// and the bouquet only drifts on desktop while someone is using the page (use-bob.ts).
import {
  type CatalogResponse,
  sceneColors,
  sceneLighting,
  seedPalette,
} from '@bloom-builder/shared';
import { ContactShadows } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { bouquetSize } from '@/lib/builder/slots';
import { useLayoutMode } from '@/lib/builder/use-layout-mode';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BouquetStems } from './BouquetStems';
import { CAMERA_FOV, type CameraMode, cameraModeFor, FLOAT_HEIGHT } from './camera-config';
import { CameraRig, fitDistance } from './CameraRig';
import { CloudPedestal, PEDESTAL_TOP_Y } from './Props';
import {
  DEBUG_ENABLED,
  debugToneMapping,
  isLightTest,
  LightTestSpheres,
  SceneDebug,
  type ToneMappingName,
  toneMappingOf,
} from './SceneDebug';
import { useBob } from './use-bob';
import { BouquetWrap } from './wrap/BouquetWrap';

/**
 * DESIGN.md §7 intensities were tuned in three's legacy light units; three.js uses physically
 * based units since r155 (≈ ×π darker). This restores the look, a little under π.
 */
const LIGHT_UNIT_SCALE = 2.4;
/** Height of the bottom of the bouquet: floating a little above the cloud. */
const BOUQUET_Y = PEDESTAL_TOP_Y + FLOAT_HEIGHT;

/**
 * drei ContactShadows drawn as authored: the shadow is a 2D overlay, so it skips tone mapping
 * (tone-mapped, its faint edges show as a grey rectangle round the cloud).
 */
function SoftShadow(props: ComponentProps<typeof ContactShadows>) {
  const group = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    group.current?.traverse((node) => {
      const material = (node as THREE.Mesh).material as THREE.Material | undefined;
      if (material && 'toneMapped' in material) material.toneMapped = false;
    });
  }, []);
  return <ContactShadows ref={group} {...props} />;
}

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

  // Landing: the cloud dips to scaleY .97 and springs back (DESIGN.md §8).
  const onLand = useCallback(() => {
    if (!pedestal.current || reducedMotion) return;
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
      <group position={[0, BOUQUET_Y, 0]} visible={!hidden}>
        <group ref={drift}>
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
      </group>
      <CloudPedestal ref={pedestal} />
      {/* Soft shadow of the floating bouquet on the cloud top. */}
      <SoftShadow
        position={[0, PEDESTAL_TOP_Y + 0.002, 0]}
        scale={sceneLighting.contactShadowScale}
        far={0.6}
        resolution={256}
        blur={sceneLighting.contactShadowBlur}
        opacity={sceneLighting.contactShadowOpacity + (dragging ? 0.08 : 0)}
        color={sceneColors.contactShadow}
      />
      {/* The cloud's own shadow (static: drawn once). */}
      <SoftShadow
        position={[0, -0.062, 0]}
        scale={sceneLighting.pedestalShadowScale}
        far={0.1}
        frames={1}
        resolution={256}
        blur={sceneLighting.contactShadowBlur}
        opacity={sceneLighting.contactShadowOpacity}
        color={sceneColors.contactShadow}
      />
    </>
  );
}

/** Where the key light aims and its shadow camera centres: the middle of the floating bouquet. */
const SHADOW_CENTRE = new THREE.Vector3(0, BOUQUET_Y + 0.24, 0);
/** How far up the key direction the light (and its shadow camera) sits from that centre. */
const KEY_DISTANCE = 1.2;

/**
 * Key light (DESIGN.md §7) with the real-time shadow of the bouquet: an orthographic shadow camera
 * just big enough for the bouquet, so 1024² texels go a long way.
 */
function KeyLight({ mode }: { mode: CameraMode }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const invalidate = useThree((s) => s.invalidate);
  const { shadow } = sceneLighting;
  const mapSize = mode === 'desktop' ? shadow.mapSize : shadow.mapSizeMobile;
  const position = useMemo(() => {
    const dir = new THREE.Vector3(...sceneLighting.keyPosition).normalize();
    return SHADOW_CENTRE.clone().addScaledVector(dir, KEY_DISTANCE);
  }, []);

  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.copy(SHADOW_CENTRE);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera;
    cam.left = cam.bottom = -shadow.extent;
    cam.right = cam.top = shadow.extent;
    cam.near = KEY_DISTANCE - 0.5;
    cam.far = KEY_DISTANCE + 0.5;
    cam.updateProjectionMatrix();
    l.shadow.mapSize.set(mapSize, mapSize);
    l.shadow.map?.dispose();
    l.shadow.map = null;
    l.shadow.radius = shadow.radius;
    l.shadow.intensity = shadow.intensity;
    l.shadow.bias = shadow.bias;
    l.shadow.normalBias = shadow.normalBias;
    l.shadow.needsUpdate = true;
    invalidate();
  }, [mapSize, shadow, invalidate]);

  return (
    <directionalLight
      ref={light}
      position={position}
      color={sceneColors.directional}
      intensity={sceneLighting.keyIntensity * LIGHT_UNIT_SCALE}
      castShadow
    />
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
      <hemisphereLight
        args={[
          sceneColors.hemisphereSky,
          sceneColors.hemisphereGround,
          sceneLighting.hemisphereIntensity * LIGHT_UNIT_SCALE,
        ]}
      />
      <KeyLight mode={mode} />
      <directionalLight
        position={[...sceneLighting.fillPosition]}
        color={sceneColors.fill}
        intensity={sceneLighting.fillIntensity * LIGHT_UNIT_SCALE}
      />
      <CameraRig mode={mode} reducedMotion={reducedMotion} />
      <Bouquet catalog={catalog} mode={mode} reducedMotion={reducedMotion} hidden={lightTest} />
      {lightTest && <LightTestSpheres />}
      {DEBUG_ENABLED && <SceneDebug />}
    </Canvas>
  );
}
