'use client';

// Stems in the bouquet (SPEC §6 "การเพิ่มดอก" / "การจัดดอก"):
// - a new stem flies from the tapped card along a bezier (650ms, one spin) and lands with
//   elastic.out(1, 0.55) (450ms) — reduced motion: it just fades in (150ms) where it belongs;
// - tap selects it (the bin tool removes it); drag moves it on a camera-facing plane through the
//   stem, clamped to the bouquet zone, lifted a little while dragging.
import { type CatalogFlower, sceneLighting, themeColors } from '@bloom-builder/shared';
import { type ThreeEvent, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { clampToZone } from '@/lib/builder/placement';
import { type BouquetStem, STEM_EULER_ORDER, type Vec3 } from '@/lib/builder/types';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { CAMERA_TARGET } from './CameraRig';
import { FlowerModel } from './models/FlowerModel';

const DRAG_THRESHOLD_PX = 4;
const highlight = new THREE.Color(themeColors.olive);

/** Turn the orbit controls off while a stem is dragged (they share the canvas pointer events). */
function setOrbitEnabled(controls: unknown, enabled: boolean) {
  if (controls && typeof controls === 'object' && 'enabled' in controls) {
    (controls as { enabled: boolean }).enabled = enabled;
  }
}

function eachMaterial(root: THREE.Object3D, fn: (m: THREE.MeshStandardMaterial) => void) {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) if (m instanceof THREE.MeshStandardMaterial) fn(m);
  });
}

function bezier(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
) {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u)
    .addScaledVector(b, 2 * u * t)
    .addScaledVector(c, t * t);
}

interface StemNodeProps {
  stem: BouquetStem;
  flower: CatalogFlower;
  selected: boolean;
  reducedMotion: boolean;
  onLand: () => void;
  onDragChange: (dragging: boolean) => void;
}

function StemNode({ stem, flower, selected, reducedMotion, onLand, onDragChange }: StemNodeProps) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);
  const moveStem = useBuilderStore((s) => s.moveStem);
  const selectStem = useBuilderUiStore((s) => s.selectStem);
  const animating = useRef(false);
  const drag = useRef<{
    plane: THREE.Plane;
    offset: THREE.Vector3;
    startX: number;
    startY: number;
    moved: boolean;
    position: Vec3;
  } | null>(null);

  // Arrival: fly in from the tapped card, or fade in (reduced motion / undo / page revisit).
  useLayoutEffect(() => {
    const node = group.current;
    if (!node) return;
    const final = new THREE.Vector3(stem.position.x, stem.position.y, stem.position.z);
    // Peek (not take) so React's dev double-mount can replay it; removed once landed.
    const origin = useBuilderUiStore.getState().spawnOrigins[stem.id];
    const forget = () => useBuilderUiStore.getState().takeSpawnOrigin(stem.id);

    if (!origin || reducedMotion) {
      eachMaterial(node, (m) => {
        m.transparent = true;
        m.opacity = 0;
      });
      const fade = { o: 0 };
      const tween = gsap.to(fade, {
        o: 1,
        duration: 0.15,
        onUpdate: () => {
          eachMaterial(node, (m) => (m.opacity = fade.o));
          invalidate();
        },
        onComplete: () => {
          eachMaterial(node, (m) => (m.transparent = false));
          forget();
          invalidate();
        },
      });
      return () => {
        tween.kill();
      };
    }

    // Start where the card is on screen (it may be outside the canvas, e.g. the desktop panel).
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      THREE.MathUtils.clamp(((origin.x - rect.left) / rect.width) * 2 - 1, -1.6, 1.6),
      THREE.MathUtils.clamp(-((origin.y - rect.top) / rect.height) * 2 + 1, -1.6, 1.6),
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const start = raycaster.ray.at(
      camera.position.distanceTo(CAMERA_TARGET) * 0.55,
      new THREE.Vector3(),
    );
    const control = start.clone().lerp(final, 0.5);
    control.y = Math.max(start.y, final.y) + 0.3;
    const spinTo = stem.rotation.y;

    animating.current = true;
    node.position.copy(start);
    node.scale.setScalar(0.55);
    const flight = { t: 0 };
    const timeline = gsap
      .timeline({
        onUpdate: invalidate,
        onComplete: () => {
          animating.current = false;
          forget();
        },
      })
      .to(flight, {
        t: 1,
        duration: 0.65,
        ease: 'power1.inOut',
        onUpdate: () => {
          bezier(start, control, final, flight.t, node.position);
          node.rotation.y = spinTo - (1 - flight.t) * Math.PI * 2;
          node.scale.setScalar(0.55 + 0.3 * flight.t);
        },
      })
      .call(onLand)
      .to(node.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'elastic.out(1, 0.55)' });
    return () => {
      timeline.kill();
      animating.current = false;
    };
    // Arrival runs once per stem; later moves come through the position prop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Selected stem: an olive glow and a slight lift in size, so it is clear what the bin removes.
  useEffect(() => {
    const node = group.current;
    if (!node) return;
    eachMaterial(node, (m) => {
      m.emissive.copy(selected ? highlight : new THREE.Color(0x000000));
      m.emissiveIntensity = selected ? 0.45 : 0;
    });
    if (!animating.current) node.scale.setScalar(stem.scale * (selected ? 1.06 : 1));
    invalidate();
  }, [selected, invalidate, stem.scale]);

  function endDrag(event: ThreeEvent<PointerEvent>) {
    const state = drag.current;
    if (!state) return;
    (event.target as Element | null)?.releasePointerCapture?.(event.pointerId);
    drag.current = null;
    setOrbitEnabled(get().controls, true);
    onDragChange(false);
    group.current?.position.set(state.position.x, state.position.y, state.position.z);
    if (state.moved) moveStem(stem.id, state.position);
    invalidate();
  }

  return (
    <group
      ref={group}
      position={[stem.position.x, stem.position.y, stem.position.z]}
      rotation={[stem.rotation.x, stem.rotation.y, stem.rotation.z, STEM_EULER_ORDER]}
      scale={stem.scale}
      onPointerDown={(event) => {
        event.stopPropagation();
        selectStem(stem.id);
        const node = group.current;
        if (!node || animating.current) return;
        (event.target as Element | null)?.setPointerCapture?.(event.pointerId);
        const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, node.position);
        const hit = event.ray.intersectPlane(plane, new THREE.Vector3());
        drag.current = {
          plane,
          offset: hit ? node.position.clone().sub(hit) : new THREE.Vector3(),
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
          position: { x: node.position.x, y: node.position.y, z: node.position.z },
        };
        setOrbitEnabled(get().controls, false);
      }}
      onPointerMove={(event) => {
        const state = drag.current;
        const node = group.current;
        if (!state || !node) return;
        event.stopPropagation();
        if (!state.moved) {
          const dx = event.clientX - state.startX;
          const dy = event.clientY - state.startY;
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          state.moved = true;
          onDragChange(true);
        }
        const hit = event.ray.intersectPlane(state.plane, new THREE.Vector3());
        if (!hit) return;
        hit.add(state.offset);
        state.position = clampToZone({ x: hit.x, y: hit.y, z: hit.z });
        node.position.set(
          state.position.x,
          state.position.y + sceneLighting.dragLift,
          state.position.z,
        );
        invalidate();
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <FlowerModel modelKey={flower.modelKey} colorHex={flower.colorHex} />
    </group>
  );
}

export interface BouquetStemsProps {
  flowersById: ReadonlyMap<string, CatalogFlower>;
  reducedMotion: boolean;
  onLand: () => void;
  onDragChange: (dragging: boolean) => void;
}

export function BouquetStems({
  flowersById,
  reducedMotion,
  onLand,
  onDragChange,
}: BouquetStemsProps) {
  const stems = useBuilderStore((s) => s.stems);
  const selectedStemId = useBuilderUiStore((s) => s.selectedStemId);
  return (
    <>
      {stems.map((stem) => {
        const flower = flowersById.get(stem.flowerId);
        if (!flower) return null;
        return (
          <StemNode
            key={stem.id}
            stem={stem}
            flower={flower}
            selected={stem.id === selectedStemId}
            reducedMotion={reducedMotion}
            onLand={onLand}
            onDragChange={onDragChange}
          />
        );
      })}
    </>
  );
}
