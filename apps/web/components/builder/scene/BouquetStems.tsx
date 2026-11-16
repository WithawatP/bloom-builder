'use client';

// Stems in the bouquet (SPEC §6 "การเพิ่มดอก" / "การจัดดอก"). Every stem stands in a fixed slot
// (lib/builder/slots.ts, poses from lib/builder/bouquet-layout.ts):
// - a new stem flies from the tapped card along a bezier (650ms, one spin) into its slot and lands
//   with elastic.out(1, 0.55) (450ms) — reduced motion: it just fades in (150ms) in place;
// - when slots change (swap, move, small ↔ large bouquet, undo) stems glide to their new pose;
// - tap = select / swap with the selected stem; drag = follow the pointer, then drop on another
//   stem (swap), on a leaf (move into that empty slot) or anywhere else (glide back).
// Empty slots of a large bouquet hold decorative leaves (not stems, not priced, not in state).
import { type CatalogFlower, sceneColors, sceneLighting, themeColors } from '@bloom-builder/shared';
import { type ThreeEvent, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { HEAD_RADIUS, LARGE_HEADS, headPosition, stemPose } from '@/lib/builder/bouquet-layout';
import { arrangeBouquet, type SlotIndex, type Spot, spotKey } from '@/lib/builder/slots';
import { builderActions, type DropTarget } from '@/stores/builder-actions';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { TARGET as CAMERA_TARGET } from './CameraRig';
import { FlowerModel } from './models/FlowerModel';

const DRAG_THRESHOLD_PX = 4;
/** A drop counts on a target whose head is this close on screen (at least). */
const MIN_DROP_RADIUS_PX = 28;
const GLIDE_SECONDS = 0.45;
const SELECTED_SCALE = 1.06;
const HOVER_SCALE = 1.08;
const UP = new THREE.Vector3(0, 1, 0);
const highlight = new THREE.Color(themeColors.olive);
const black = new THREE.Color(0x000000);

interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

const poseCache = new Map<string, Pose>();
/** three.js transform of a flower standing in `spot` (cached: poses never change). */
function poseFor(spot: Spot): Pose {
  const key = spotKey(spot);
  let pose = poseCache.get(key);
  if (!pose) {
    const { bottom, direction, spin } = stemPose(spot);
    pose = {
      position: new THREE.Vector3(bottom.x, bottom.y, bottom.z),
      quaternion: new THREE.Quaternion()
        .setFromUnitVectors(UP, new THREE.Vector3(direction.x, direction.y, direction.z))
        .multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin)),
    };
    poseCache.set(key, pose);
  }
  return pose;
}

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

/** Tweens a node from wherever it is now to `pose` (or jumps there under reduced motion). */
function useGlide(reducedMotion: boolean) {
  const invalidate = useThree((s) => s.invalidate);
  const tween = useRef<gsap.core.Tween | null>(null);
  useEffect(() => () => void tween.current?.kill(), []);
  return useCallback(
    (node: THREE.Object3D, pose: Pose) => {
      tween.current?.kill();
      if (reducedMotion) {
        node.position.copy(pose.position);
        node.quaternion.copy(pose.quaternion);
        invalidate();
        return;
      }
      const fromPosition = node.position.clone();
      const fromQuaternion = node.quaternion.clone();
      const progress = { t: 0 };
      tween.current = gsap.to(progress, {
        t: 1,
        duration: GLIDE_SECONDS,
        ease: 'power2.inOut',
        onUpdate: () => {
          node.position.lerpVectors(fromPosition, pose.position, progress.t);
          node.quaternion.slerpQuaternions(fromQuaternion, pose.quaternion, progress.t);
          invalidate();
        },
      });
    },
    [invalidate, reducedMotion],
  );
}

interface DragApi {
  findTarget: (clientX: number, clientY: number, stemId: string) => DropTarget | null;
  setHover: (target: DropTarget | null) => void;
  setDragging: (stemId: string | null) => void;
}

const targetKey = (target: DropTarget | null) =>
  target === null ? null : target.kind === 'stem' ? `stem:${target.stemId}` : `slot:${target.slot}`;

interface StemNodeProps {
  stemId: string;
  flower: CatalogFlower;
  pose: Pose;
  selected: boolean;
  hovered: boolean;
  reducedMotion: boolean;
  onLand: () => void;
  drag: DragApi;
}

function StemNode({
  stemId,
  flower,
  pose,
  selected,
  hovered,
  reducedMotion,
  onLand,
  drag,
}: StemNodeProps) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);
  const glide = useGlide(reducedMotion);
  // The latest pose, read by the flight so a slot change mid-flight lands in the right place.
  const target = useRef(pose);
  useLayoutEffect(() => {
    target.current = pose;
  }, [pose]);
  const animating = useRef(false);
  const pointer = useRef<{
    plane: THREE.Plane;
    offset: THREE.Vector3;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  // Arrival: fly in from the tapped card, or fade in (reduced motion / undo / page revisit).
  useLayoutEffect(() => {
    const node = group.current;
    if (!node) return;
    // Peek (not take) so React's dev double-mount can replay it; removed once landed.
    const origin = useBuilderUiStore.getState().spawnOrigins[stemId];
    const forget = () => useBuilderUiStore.getState().takeSpawnOrigin(stemId);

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
    const startWorld = raycaster.ray.at(
      camera.position.distanceTo(CAMERA_TARGET) * 0.55,
      new THREE.Vector3(),
    );
    const start = node.parent ? node.parent.worldToLocal(startWorld) : startWorld;
    const control = start.clone().lerp(target.current.position, 0.5);
    control.y = Math.max(start.y, target.current.position.y) + 0.3;
    const spin = new THREE.Quaternion();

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
          const final = target.current;
          bezier(start, control, final.position, flight.t, node.position);
          // One full turn round the vertical axis on the way in.
          spin.setFromAxisAngle(UP, -(1 - flight.t) * Math.PI * 2);
          node.quaternion.multiplyQuaternions(spin, final.quaternion);
          node.scale.setScalar(0.55 + 0.3 * flight.t);
        },
      })
      .call(onLand)
      .to(node.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'elastic.out(1, 0.55)' });
    return () => {
      timeline.kill();
      animating.current = false;
    };
    // Arrival runs once per stem; later slot changes come through the pose prop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slot changed (swap, move, bouquet size, undo): glide there.
  const firstPose = useRef(true);
  useEffect(() => {
    if (firstPose.current) {
      firstPose.current = false;
      return;
    }
    const node = group.current;
    if (!node || animating.current || pointer.current?.moved) return;
    glide(node, pose);
  }, [pose, glide]);

  // Selected stem: an olive glow and a slight lift in size, so it is clear what the bin removes.
  // A drop target under a dragged stem grows a little.
  useEffect(() => {
    const node = group.current;
    if (!node) return;
    eachMaterial(node, (m) => {
      m.emissive.copy(selected ? highlight : black);
      m.emissiveIntensity = selected ? 0.45 : 0;
    });
    if (!animating.current) {
      node.scale.setScalar(hovered ? HOVER_SCALE : selected ? SELECTED_SCALE : 1);
    }
    invalidate();
  }, [selected, hovered, invalidate]);

  function endPointer(event: ThreeEvent<PointerEvent>) {
    const state = pointer.current;
    if (!state) return;
    event.stopPropagation();
    (event.target as Element | null)?.releasePointerCapture?.(event.pointerId);
    pointer.current = null;
    setOrbitEnabled(get().controls, true);
    if (!state.moved) {
      builderActions.tapStem(stemId);
      return;
    }
    drag.setDragging(null);
    drag.setHover(null);
    const dropOn = drag.findTarget(event.clientX, event.clientY, stemId);
    builderActions.dropStem(stemId, dropOn);
    // Glide to the stem's slot: the old one when nothing changed, otherwise the pose effect takes
    // over with the new slot on the next render.
    const node = group.current;
    if (node) glide(node, target.current);
  }

  return (
    <group
      ref={group}
      position={pose.position}
      quaternion={pose.quaternion}
      onPointerDown={(event) => {
        event.stopPropagation();
        const node = group.current;
        if (!node || animating.current) return;
        (event.target as Element | null)?.setPointerCapture?.(event.pointerId);
        const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
        const world = node.getWorldPosition(new THREE.Vector3());
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, world);
        const hit = event.ray.intersectPlane(plane, new THREE.Vector3());
        const parent = node.parent;
        pointer.current = {
          plane,
          offset:
            hit && parent
              ? node.position.clone().sub(parent.worldToLocal(hit))
              : new THREE.Vector3(),
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
        };
        setOrbitEnabled(get().controls, false);
      }}
      onPointerMove={(event) => {
        const state = pointer.current;
        const node = group.current;
        if (!state || !node) return;
        event.stopPropagation();
        if (!state.moved) {
          const dx = event.clientX - state.startX;
          const dy = event.clientY - state.startY;
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          state.moved = true;
          drag.setDragging(stemId);
        }
        const hit = event.ray.intersectPlane(state.plane, new THREE.Vector3());
        if (!hit || !node.parent) return;
        node.parent.worldToLocal(hit).add(state.offset);
        node.position.set(hit.x, hit.y + sceneLighting.dragLift, hit.z);
        drag.setHover(drag.findTarget(event.clientX, event.clientY, stemId));
        invalidate();
      }}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
    >
      <FlowerModel modelKey={flower.modelKey} colorHex={flower.colorHex} />
    </group>
  );
}

// Decorative leaves for an empty slot of a large bouquet.
const leafGeometry = (() => {
  const g = new THREE.ConeGeometry(0.022, 0.085, 4, 1);
  g.scale(1, 1, 0.22);
  g.translate(0, 0.0425, 0);
  return g;
})();
const sprigStem = new THREE.CylinderGeometry(0.004, 0.005, 0.3, 5, 1);
const LEAVES = [
  { y: 0.27, spin: 0, tilt: 0.75, color: sceneColors.foliage },
  { y: 0.285, spin: 2.2, tilt: 0.6, color: sceneColors.foliageLight },
  { y: 0.3, spin: 4.2, tilt: 0.5, color: sceneColors.foliage },
  { y: 0.31, spin: 1.1, tilt: 0.15, color: sceneColors.foliageLight },
];

function LeafSprig({
  slot,
  hovered,
  reducedMotion,
}: {
  slot: SlotIndex;
  hovered: boolean;
  reducedMotion: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const pose = poseFor({ size: 'large', slot });

  // Pop in (springy), or appear at once under reduced motion.
  useLayoutEffect(() => {
    const node = group.current;
    if (!node || reducedMotion) return;
    const tween = gsap.fromTo(
      node.scale,
      { x: 0.01, y: 0.01, z: 0.01 },
      { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(1.6)', onUpdate: invalidate },
    );
    return () => {
      tween.kill();
    };
  }, [invalidate, reducedMotion]);

  const firstHover = useRef(true);
  useEffect(() => {
    // Skip the mount so the pop-in keeps control of the scale.
    if (firstHover.current) {
      firstHover.current = false;
      return;
    }
    group.current?.scale.setScalar(hovered ? HOVER_SCALE : 1);
    invalidate();
  }, [hovered, invalidate]);

  return (
    <group
      ref={group}
      position={pose.position}
      quaternion={pose.quaternion}
      onClick={(event) => {
        event.stopPropagation();
        builderActions.tapEmptySlot(slot);
      }}
    >
      <mesh geometry={sprigStem} position={[0, 0.15, 0]}>
        <meshStandardMaterial color={sceneColors.foliageShadow} flatShading />
      </mesh>
      {LEAVES.map((leaf, i) => (
        <mesh
          key={i}
          geometry={leafGeometry}
          position={[0, leaf.y, 0]}
          rotation={[leaf.tilt, leaf.spin, 0, 'YXZ']}
        >
          <meshStandardMaterial color={leaf.color} flatShading roughness={0.85} />
        </mesh>
      ))}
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
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const root = useRef<THREE.Group>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const arrangement = useMemo(() => arrangeBouquet(stems), [stems]);
  const stemsById = useMemo(() => new Map(stems.map((s) => [s.id, s])), [stems]);

  // Every place a dragged stem can be dropped: the other stems and the leaves.
  const targets = useMemo(
    () => [
      ...arrangement.placements.map((p) => ({
        target: { kind: 'stem', stemId: p.stemId } as DropTarget,
        head: headPosition(p.spot),
      })),
      ...arrangement.emptySlots.map((slot) => ({
        target: { kind: 'slot', slot } as DropTarget,
        head: LARGE_HEADS[slot],
      })),
    ],
    [arrangement],
  );

  const findTarget = useCallback(
    (clientX: number, clientY: number, stemId: string): DropTarget | null => {
      const group = root.current;
      if (!group) return null;
      const rect = gl.domElement.getBoundingClientRect();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const toScreen = (v: THREE.Vector3) => {
        v.project(camera);
        return {
          x: rect.left + ((v.x + 1) / 2) * rect.width,
          y: rect.top + ((1 - v.y) / 2) * rect.height,
        };
      };
      let best: DropTarget | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const { target, head } of targets) {
        if (target.kind === 'stem' && target.stemId === stemId) continue;
        const centre = group.localToWorld(new THREE.Vector3(head.x, head.y, head.z));
        const edge = toScreen(centre.clone().addScaledVector(right, HEAD_RADIUS));
        const c = toScreen(centre);
        const radius = Math.max(MIN_DROP_RADIUS_PX, Math.hypot(edge.x - c.x, edge.y - c.y) * 1.2);
        const distance = Math.hypot(c.x - clientX, c.y - clientY);
        if (distance <= radius && distance < bestDistance) {
          best = target;
          bestDistance = distance;
        }
      }
      return best;
    },
    [camera, gl, targets],
  );

  const drag = useMemo<DragApi>(
    () => ({
      findTarget,
      setHover: (target) => setHoverKey(targetKey(target)),
      setDragging: (stemId) => {
        setDraggingId(stemId);
        onDragChange(stemId !== null);
      },
    }),
    [findTarget, onDragChange],
  );

  return (
    <group ref={root}>
      {arrangement.placements.map((placement) => {
        const stem = stemsById.get(placement.stemId);
        const flower = stem && flowersById.get(stem.flowerId);
        if (!flower) return null;
        return (
          <StemNode
            key={placement.stemId}
            stemId={placement.stemId}
            flower={flower}
            pose={poseFor(placement.spot)}
            selected={placement.stemId === selectedStemId || placement.stemId === draggingId}
            hovered={hoverKey === `stem:${placement.stemId}`}
            reducedMotion={reducedMotion}
            onLand={onLand}
            drag={drag}
          />
        );
      })}
      {arrangement.emptySlots.map((slot) => (
        <LeafSprig
          key={`leaf-${slot}`}
          slot={slot}
          hovered={hoverKey === `slot:${slot}`}
          reducedMotion={reducedMotion}
        />
      ))}
    </group>
  );
}
