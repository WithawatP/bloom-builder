'use client';

// Development-only hooks for the review pack (`pnpm shots`, apps/web/scripts/shots.mjs). Never
// active in a production build:
// - window.__bbDebug: the bouquet / UI stores, the camera angle, a world → screen projection and a
//   count of drawn frames, so a script can set up a bouquet and wait for it to be drawn;
// - ?lightTest=1: a mid-grey (#bfbfbf) and a white sphere over the cloud instead of the bouquet,
//   to measure the colour of the light (DESIGN.md §7).
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { TARGET } from './CameraRig';

export const DEBUG_ENABLED = process.env.NODE_ENV !== 'production';

/** True when the page was opened with ?lightTest=1 (development builds only). */
export function isLightTest(): boolean {
  if (!DEBUG_ENABLED || typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('lightTest') === '1';
}

const TONE_MAPPINGS = {
  none: THREE.NoToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  neutral: THREE.NeutralToneMapping,
} as const;
export type ToneMappingName = keyof typeof TONE_MAPPINGS;

export function toneMappingOf(name: ToneMappingName): THREE.ToneMapping {
  return TONE_MAPPINGS[name];
}

/** ?toneMapping=none|aces|agx|neutral overrides the token to compare them (development only). */
export function debugToneMapping(): ToneMappingName | null {
  if (!DEBUG_ENABLED || typeof window === 'undefined') return null;
  const name = new URLSearchParams(window.location.search).get('toneMapping');
  return name && name in TONE_MAPPINGS ? (name as ToneMappingName) : null;
}

/** The two test spheres, in world units (the cloud top is at y ≈ 0.016). */
export const LIGHT_TEST_SPHERES = [
  { name: 'grey', color: '#bfbfbf', position: [-0.085, 0.2, 0] as const, radius: 0.07 },
  { name: 'white', color: '#ffffff', position: [0.085, 0.2, 0] as const, radius: 0.07 },
] as const;

export function LightTestSpheres() {
  return (
    <>
      {LIGHT_TEST_SPHERES.map((s) => (
        <mesh key={s.name} position={[...s.position]}>
          <sphereGeometry args={[s.radius, 64, 32]} />
          <meshStandardMaterial color={s.color} roughness={0.9} />
        </mesh>
      ))}
    </>
  );
}

export interface BuilderDebugApi {
  builder: typeof useBuilderStore;
  ui: typeof useBuilderUiStore;
  /** Frames drawn so far (the canvas renders on demand). */
  frames: () => number;
  /** Orbit the camera to this azimuth (radians, 0 = front, + = round to the viewer's right). */
  setAzimuth: (theta: number) => void;
  /** The camera's angles in degrees: polar from straight up, azimuth from the front. */
  camera: () => { polarDeg: number; azimuthDeg: number };
  /** Viewport (client) coordinates of a world point. */
  project: (point: [number, number, number]) => { x: number; y: number };
  invalidate: () => void;
  lightTestSpheres: typeof LIGHT_TEST_SPHERES;
  /** Frames per second while the canvas is kept drawing for `ms`, and the GPU it ran on. */
  measureFps: (ms: number) => Promise<{ fps: number; renderer: string }>;
  /** Triangles of every visible mesh in the scene, and of the last frame drawn. */
  triangles: () => { scene: number; lastFrame: number };
}

declare global {
  interface Window {
    __bbDebug?: BuilderDebugApi;
  }
}

export function SceneDebug() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
  });

  useEffect(() => {
    if (!DEBUG_ENABLED) return;
    window.__bbDebug = {
      builder: useBuilderStore,
      ui: useBuilderUiStore,
      frames: () => frames.current,
      setAzimuth(theta) {
        const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(TARGET));
        s.theta = theta;
        camera.position.setFromSpherical(s).add(TARGET);
        camera.lookAt(TARGET);
        const controls = get().controls as { update?: () => void } | null;
        controls?.update?.();
        invalidate();
      },
      camera() {
        const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(TARGET));
        const round = (r: number) => Math.round(THREE.MathUtils.radToDeg(r) * 10) / 10;
        return { polarDeg: round(s.phi), azimuthDeg: round(s.theta) };
      },
      project([x, y, z]) {
        const rect = gl.domElement.getBoundingClientRect();
        const v = new THREE.Vector3(x, y, z).project(camera);
        return {
          x: rect.left + ((v.x + 1) / 2) * rect.width,
          y: rect.top + ((1 - v.y) / 2) * rect.height,
        };
      },
      invalidate,
      lightTestSpheres: LIGHT_TEST_SPHERES,
      measureFps(ms) {
        return new Promise((resolve) => {
          const start = performance.now();
          const first = frames.current;
          const tick = () => {
            if (performance.now() - start < ms) {
              invalidate();
              requestAnimationFrame(tick);
              return;
            }
            const ctx = gl.getContext();
            const info = ctx.getExtension('WEBGL_debug_renderer_info');
            const renderer = String(
              info
                ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL)
                : ctx.getParameter(ctx.RENDERER),
            );
            const seconds = (performance.now() - start) / 1000;
            resolve({ fps: Math.round(((frames.current - first) / seconds) * 10) / 10, renderer });
          };
          requestAnimationFrame(tick);
        });
      },
      triangles() {
        let count = 0;
        scene.traverseVisible((node) => {
          const mesh = node as THREE.Mesh;
          if (!mesh.isMesh) return;
          const g = mesh.geometry;
          count += (g.index ? g.index.count : g.attributes.position!.count) / 3;
        });
        return { scene: Math.round(count), lastFrame: gl.info.render.triangles };
      },
    };
    return () => {
      delete window.__bbDebug;
    };
  }, [camera, gl, get, invalidate, scene]);

  return null;
}
