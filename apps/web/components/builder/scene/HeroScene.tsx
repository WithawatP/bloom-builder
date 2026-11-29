'use client';

// The home page hero (M4.2): a curated bouquet on the cloud, read only, built from the builder's
// own scene parts (cloud, wrap, filler greenery, flower models, lights, shadows). Loaded with
// next/dynamic (ssr: false) once the page is idle; a pre-rendered still stands in until then.
// Budget: dpr ≤ 1.5; it draws 30 frames a second only while it turns by itself (on screen, tab
// open, no reduced motion), on demand otherwise (a drag), and not at all off screen. Drag turns the
// camera up to ±35° (no zoom, no pan, no tilt) and pauses the slow turn; reduced motion: no turn, drag
// still works.
import { sceneColors, sceneLighting } from '@bloom-builder/shared';
import { OrbitControls, useProgress } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { fillerPlacements } from '@/lib/builder/fillers';
import { arrangeBouquet, bouquetSize } from '@/lib/builder/slots';
import type { BouquetStem } from '@/lib/builder/types';
import { heroBouquet, type HeroKey } from '@/lib/hero/bouquets';
import { BASE_POLAR, CAMERA_FOV, type CameraMode } from './camera-config';
import { fitDistance, TARGET } from './CameraRig';
import { Cloud, FootShadow, GroundShadow } from './CloudModel';
import { ContextLossWatcher } from './context-loss';
import { Fillers } from './Fillers';
import { FlowerModel } from './models/FlowerModel';
import { poseFor } from './poses';
import { BOUQUET_Y, SceneLights } from './SceneLights';
import { toneMappingOf } from './SceneDebug';
import { BouquetWrap } from './wrap/BouquetWrap';

/** The slow turn sways ±25° and back every 14 s. */
const SWAY_RADIANS = (25 * Math.PI) / 180;
/**
 * A drag turns the camera up to ±35° from the front (with the sway, at most 60°): the wrap is open
 * at the front only, so the back is never the picture (like the builder's phone diorama view).
 */
const DRAG_RADIANS = (35 * Math.PI) / 180;
const SWAY_SECONDS = 14;
/** The slow turn is drawn at this rate: smooth enough, and half the work of 60 fps. */
const TURN_FPS = 30;
/** After a drag, the slow turn comes back after this long. */
const RESUME_AFTER_MS = 1500;
/** The first sway grows from nothing over this long, so the scene leaves the still's view softly. */
const SWAY_EASE_IN_SECONDS = 2.5;

function stemsOf(key: HeroKey): BouquetStem[] {
  return heroBouquet(key).stems.map((s, i) => ({
    id: `${key}-${i}`,
    flowerId: s.flower.slug,
    slot: s.slot,
  }));
}

/** The bouquet; a new `bouquetKey` shrinks and spins the old one away and springs the new one in. */
function HeroBouquet({
  bouquetKey,
  reducedMotion,
  turning,
}: {
  bouquetKey: HeroKey;
  reducedMotion: boolean;
  /** The slow turn is on. */
  turning: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const [shown, setShown] = useState(bouquetKey);
  const swap = useRef<THREE.Group>(null);
  const drift = useRef<THREE.Group>(null);

  useEffect(() => {
    if (bouquetKey === shown) return;
    const node = swap.current;
    if (reducedMotion || !node) {
      // Not a render-time reset: the swap waits for the tween in the animated branch.
      const id = requestAnimationFrame(() => setShown(bouquetKey));
      return () => cancelAnimationFrame(id);
    }
    const timeline = gsap
      .timeline({ onUpdate: invalidate })
      .to(node.scale, { x: 0.6, y: 0.6, z: 0.6, duration: 0.18, ease: 'power2.in' })
      .to(node.rotation, { y: Math.PI / 2, duration: 0.18, ease: 'power2.in' }, 0)
      .call(() => setShown(bouquetKey))
      .set(node.rotation, { y: -Math.PI / 2 })
      .to(node.rotation, { y: 0, duration: 0.5, ease: 'power3.out' })
      .to(node.scale, { x: 1, y: 1, z: 1, duration: 0.5, ease: 'back.out(1.8)' }, '<');
    return () => {
      timeline.kill();
      node.scale.set(1, 1, 1);
      node.rotation.set(0, 0, 0);
    };
  }, [bouquetKey, shown, reducedMotion, invalidate]);

  const bouquet = heroBouquet(shown);
  // (the React compiler memoizes these)
  const stems = stemsOf(shown);
  const arrangement = arrangeBouquet(stems);
  const fillers = fillerPlacements(stems);
  const size = bouquetSize(stems.length);
  const flowerOf = new Map(bouquet.stems.map((s, i) => [`${shown}-${i}`, s.flower]));

  return (
    <>
      <group ref={drift}>
        <Cloud />
        <group position={[0, BOUQUET_Y, 0]}>
          <group ref={swap}>
            <BouquetWrap
              size={size}
              paperColor={bouquet.paperHex}
              ribbonColor={bouquet.ribbonHex}
              reducedMotion
            />
            {arrangement.placements.map((p) => {
              const flower = flowerOf.get(p.stemId);
              if (!flower) return null;
              const pose = poseFor(p.spot);
              return (
                <group key={p.stemId} position={pose.position} quaternion={pose.quaternion}>
                  <FlowerModel modelKey={flower.modelKey} colorHex={flower.colorHex} />
                </group>
              );
            })}
            <Fillers placements={fillers} hoveredSlot={null} reducedMotion />
          </group>
        </group>
        <FootShadow size={size} dragging={false} />
      </group>
      <GroundShadow drift={drift} />
      <SlowTurn on={turning} target={drift} />
    </>
  );
}

/**
 * The slow turn: the cloud and bouquet sway round like a turntable, ±SWAY_RADIANS over
 * SWAY_SECONDS (the wrap is open at the front only, so a full turn would show its back; the lights
 * stay put). Drawn TURN_FPS times a second while it is on, on demand otherwise; it carries on from
 * where it paused.
 */
function SlowTurn({ on, target }: { on: boolean; target: RefObject<THREE.Object3D | null> }) {
  const invalidate = useThree((s) => s.invalidate);
  const phase = useRef(0);
  /** Seconds turned so far (for the ease-in of the very first sway). */
  const elapsed = useRef(0);
  useEffect(() => {
    const node = target.current;
    if (!on || !node) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      // A long gap (a busy or throttled tab) must not jump.
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      phase.current += dt / SWAY_SECONDS;
      elapsed.current += dt;
      const ease = THREE.MathUtils.smoothstep(elapsed.current, 0, SWAY_EASE_IN_SECONDS);
      node.rotation.y = ease * SWAY_RADIANS * Math.sin(phase.current * 2 * Math.PI);
      invalidate();
    }, 1000 / TURN_FPS);
    return () => clearInterval(id);
  }, [on, target, invalidate]);
  return null;
}

/** Tells the page once every model has loaded and a frame of it has been drawn. */
function ReadySignal({ onReady }: { onReady: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const frames = useRef(0);
  const done = useRef(false);
  useEffect(() => {
    // On demand rendering draws nothing by itself: keep asking until the models are in.
    const id = setInterval(() => !done.current && invalidate(), 100);
    return () => clearInterval(id);
  }, [invalidate]);
  useFrame(() => {
    if (done.current || useProgress.getState().active) return;
    frames.current += 1;
    if (frames.current < 2) {
      invalidate();
      return;
    }
    done.current = true;
    onReady();
  });
  return null;
}

/**
 * Development only: `window.__bbHeroCapture(width, height = width)` renders the front view (the
 * same one the scene opens with) as a WebP data URL, for scripts/hero-stills.mjs. The camera keeps
 * the distance that fits the bouquet to the height, so a wider picture only shows more of the
 * (transparent) sides — the desktop stage cuts them off again (#11).
 */
function StillCapture() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const w = window as { __bbHeroCapture?: (width: number, height?: number) => string };
    w.__bbHeroCapture = (px: number, height = px) => {
      const camera = new THREE.PerspectiveCamera(CAMERA_FOV, px / height, 0.05, 20);
      camera.position.setFromSpherical(new THREE.Spherical(fitDistance(1), BASE_POLAR, 0));
      camera.position.add(TARGET);
      camera.lookAt(TARGET);
      camera.updateMatrixWorld();
      const size = gl.getSize(new THREE.Vector2());
      const ratio = gl.getPixelRatio();
      try {
        gl.setPixelRatio(1);
        gl.setSize(px, height, false);
        // Transparent background: a lossy page colour would show as a faint square on the page.
        gl.setClearAlpha(0);
        gl.render(scene, camera);
        return gl.domElement.toDataURL('image/webp', 0.85);
      } finally {
        gl.setClearAlpha(1);
        gl.setPixelRatio(ratio);
        gl.setSize(size.x, size.y, false);
        invalidate();
      }
    };
    return () => {
      delete w.__bbHeroCapture;
    };
  }, [gl, scene, invalidate]);
  return null;
}

export default function HeroScene({
  bouquetKey,
  label,
  active,
  reducedMotion,
  mode,
  onReady,
  onContextLost,
}: {
  bouquetKey: HeroKey;
  /** Accessible name of the canvas. */
  label: string;
  /** On screen and the tab is open: allowed to turn by itself. */
  active: boolean;
  reducedMotion: boolean;
  /** Shadow map size: 'compact' on phones. */
  mode: CameraMode;
  onReady: () => void;
  /** The WebGL context was lost for good: the page mounts a new scene (context-loss.tsx). */
  onContextLost: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const resume = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (resume.current && clearTimeout(resume.current)), []);
  const turning = active && !reducedMotion;
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const setCursor = (cursor: 'grab' | 'grabbing') => {
    const canvas = controls.current?.domElement;
    if (canvas) canvas.style.cursor = cursor;
  };

  return (
    <Canvas
      aria-label={label}
      role="img"
      dpr={[1, 1.5]}
      frameloop="demand"
      shadows={{ type: THREE.PCFShadowMap }}
      gl={{
        antialias: true,
        powerPreference: 'low-power',
        toneMapping: toneMappingOf(sceneLighting.toneMapping),
        toneMappingExposure: sceneLighting.exposure,
      }}
      camera={{
        fov: CAMERA_FOV,
        near: 0.05,
        far: 20,
        position: new THREE.Vector3()
          .setFromSpherical(new THREE.Spherical(fitDistance(1), BASE_POLAR, 0))
          .add(TARGET),
      }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor(sceneColors.clear);
        camera.lookAt(TARGET);
      }}
      // Drag turns the bouquet: grab, grabbing while held (set by the controls below).
      style={{ touchAction: 'pan-y', cursor: 'grab' }}
    >
      <SceneLights mode={mode} />
      <OrbitControls
        makeDefault
        target={TARGET}
        enableZoom={false}
        enablePan={false}
        enableDamping={!reducedMotion}
        dampingFactor={0.12}
        rotateSpeed={0.6}
        minPolarAngle={BASE_POLAR}
        maxPolarAngle={BASE_POLAR}
        minAzimuthAngle={-DRAG_RADIANS}
        maxAzimuthAngle={DRAG_RADIANS}
        ref={controls}
        onStart={() => {
          if (resume.current) clearTimeout(resume.current);
          setDragging(true);
          setCursor('grabbing');
        }}
        onEnd={() => {
          resume.current = setTimeout(() => setDragging(false), RESUME_AFTER_MS);
          setCursor('grab');
        }}
      />
      <HeroBouquet
        bouquetKey={bouquetKey}
        reducedMotion={reducedMotion}
        turning={turning && !dragging}
      />
      <ReadySignal onReady={onReady} />
      <ContextLossWatcher onLost={onContextLost} />
      <StillCapture />
    </Canvas>
  );
}
