'use client';

// Stems in the bouquet (SPEC §6 "การเพิ่มดอก" / "การจัดดอก"). Every stem stands in a fixed slot
// (lib/builder/slots.ts, poses from lib/builder/bouquet-layout.ts):
// - a new stem flies from the tapped card along a bezier (650ms, one spin) into its slot and lands
//   with elastic.out(1, 0.55) (450ms) — reduced motion: it just fades in (150ms) in place;
// - when slots change (swap, move, small ↔ large bouquet, undo) stems glide to their new pose;
// - tap = select / swap with the selected stem; drag = follow the pointer, then drop on another
//   stem (swap), on an empty slot (move there) or anywhere else (glide back).
// Filler greenery (Fillers.tsx, lib/builder/fillers.ts) surrounds the heads and fills empty slots
// of a large bouquet — decoration, not stems: no price, not in state, no pointer events. An empty
// slot keeps an invisible target at its head, so tapping it (or dropping a stem on it) still works.
// A flower card dragged from the picker (desktop, M4.3, components/builder/useCardDrag.tsx) asks
// `cardTargetAt` what is under the pointer; while it is dragged, empty slots show faint rings and
// the place it would land is highlighted (a ring, or the stem it would replace glows).
import { type CatalogFlower, sceneLighting, themeColors, themeMotion } from '@bloom-builder/shared';
import { Billboard } from '@react-three/drei';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CONE, gatherPoint, HEAD_RADIUS, headCentre } from '@/lib/builder/bouquet-layout';
import type { CardDropTarget } from '@/lib/builder/card-drop';
import { fillerPlacements } from '@/lib/builder/fillers';
import {
  arrangeBouquet,
  nextFreeSlot,
  SLOTS,
  SMALL_LAYOUTS,
  type SlotIndex,
} from '@/lib/builder/slots';
import { playSound } from '@/lib/sound/engine';
import { builderActions, type DropTarget } from '@/stores/builder-actions';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { TARGET as CAMERA_TARGET } from './CameraRig';
import { Fillers } from './Fillers';
import { FlowerModel } from './models/FlowerModel';
import { type Pose, poseFor } from './poses';

const DRAG_THRESHOLD_PX = 4;
/** A drop counts on a target whose head is this close on screen (at least). */
const MIN_DROP_RADIUS_PX = 28;
const GLIDE_SECONDS = 0.45;
const SELECTED_SCALE = 1.06;
const HOVER_SCALE = 1.08;
const UP = new THREE.Vector3(0, 1, 0);
/** A card counts as over the bouquet within this many head radii around the heads (on screen). */
const BOUQUET_PADDING_RADII = 2.2;
const highlight = new THREE.Color(themeColors.olive);
const black = new THREE.Color(0x000000);

/** The canvas cursor: grab over a stem, grabbing while one is held, pointer over a tappable slot. */
function setCursor(canvas: HTMLCanvasElement, cursor: '' | 'grab' | 'grabbing' | 'pointer') {
  canvas.style.cursor = cursor;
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
    setCursor(gl.domElement, event.type === 'pointercancel' ? '' : 'grab');
    if (!state.moved) {
      if (builderActions.tapStem(stemId) === 'swapped') playSound('chime');
      return;
    }
    drag.setDragging(null);
    drag.setHover(null);
    const dropOn = drag.findTarget(event.clientX, event.clientY, stemId);
    const outcome = builderActions.dropStem(stemId, dropOn);
    // A stem put in another place chimes like a new one (M5.4).
    if (outcome === 'swapped' || outcome === 'moved') playSound('chime');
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
        setCursor(gl.domElement, 'grabbing');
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
      onPointerOver={(event) => {
        event.stopPropagation();
        if (!pointer.current) setCursor(gl.domElement, 'grab');
      }}
      onPointerOut={() => {
        if (!pointer.current) setCursor(gl.domElement, '');
      }}
    >
      <FlowerModel modelKey={flower.modelKey} colorHex={flower.colorHex} />
    </group>
  );
}

/** Invisible target over an empty slot's head: tap = move the selected stem there. */
const emptySlotTarget = new THREE.SphereGeometry(HEAD_RADIUS, 8, 6);

function EmptySlotTarget({ slot }: { slot: SlotIndex }) {
  const centre = headCentre({ size: 'large', slot });
  const gl = useThree((s) => s.gl);
  return (
    <mesh
      geometry={emptySlotTarget}
      position={[centre.x, centre.y, centre.z]}
      onClick={(event) => {
        event.stopPropagation();
        if (builderActions.tapEmptySlot(slot) === 'moved') playSound('chime');
      }}
      // Tappable only while a stem is selected (it moves there).
      onPointerOver={() => {
        if (useBuilderUiStore.getState().selectedStemId) setCursor(gl.domElement, 'pointer');
      }}
      onPointerOut={() => setCursor(gl.domElement, '')}
    >
      <meshBasicMaterial visible={false} />
    </mesh>
  );
}

/** Inner edge of a drop ring: a thin line, 8% of the radius (M5.4, half of the former 16%). */
const RING_INNER = 1 - themeMotion.ringWidth;

/**
 * Where the drop targets of a card are: an empty slot (large bouquet), or the whole bouquet (a
 * small one: one ring round its heads). Faint while a card is dragged, clear where it would land.
 * The rings breathe — grow to `ringBreatheScale` and back every `ring-breathe` (M5.4) — for as long
 * as the card is held; under reduced motion they stay still.
 */
function CardDropRings({
  rings,
  reducedMotion,
}: {
  rings: { key: string; centre: THREE.Vector3; radius: number; strong: boolean }[];
  reducedMotion: boolean;
}) {
  const breath = useRef<THREE.Group[]>([]);
  const invalidate = useThree((s) => s.invalidate);
  const started = useRef<number | null>(null);
  useFrame(({ clock }) => {
    if (reducedMotion) return;
    started.current ??= clock.elapsedTime;
    const period = themeMotion.durationMs['ring-breathe'] / 1000;
    const phase = ((clock.elapsedTime - started.current) % period) / period;
    // ease-in-out: 0 → 1 → 0 along half a cosine each way.
    const scale =
      1 + (themeMotion.ringBreatheScale - 1) * (0.5 - 0.5 * Math.cos(phase * 2 * Math.PI));
    for (const group of breath.current) group?.scale.setScalar(scale);
    // The canvas renders on demand: keep asking while the rings are up.
    invalidate();
  });
  return (
    <>
      {rings.map((ring, index) => (
        <Billboard key={ring.key} position={ring.centre}>
          <group
            ref={(group) => {
              if (group) breath.current[index] = group;
            }}
          >
            <mesh renderOrder={10}>
              <ringGeometry args={[ring.radius * RING_INNER, ring.radius, 48]} />
              <meshBasicMaterial
                color={themeColors.olive}
                transparent
                opacity={ring.strong ? 0.95 : 0.4}
                depthTest={false}
                depthWrite={false}
              />
            </mesh>
            {ring.strong && (
              <mesh renderOrder={9}>
                <circleGeometry args={[ring.radius * RING_INNER, 48]} />
                <meshBasicMaterial
                  color={themeColors.olive}
                  transparent
                  opacity={0.16}
                  depthTest={false}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        </Billboard>
      ))}
    </>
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
  const cardDrag = useBuilderUiStore((s) => s.cardDrag);
  const setCardTargetAt = useBuilderUiStore((s) => s.setCardTargetAt);
  const arrangement = useMemo(() => arrangeBouquet(stems), [stems]);
  const fillers = useMemo(() => fillerPlacements(stems), [stems]);
  const stemsById = useMemo(() => new Map(stems.map((s) => [s.id, s])), [stems]);

  // Every place a dragged stem can be dropped: the other stems and the empty slots.
  const targets = useMemo(
    () => [
      ...arrangement.placements.map((p) => ({
        target: { kind: 'stem', stemId: p.stemId } as DropTarget,
        head: headCentre(p.spot),
      })),
      ...arrangement.emptySlots.map((slot) => ({
        target: { kind: 'slot', slot } as DropTarget,
        head: headCentre({ size: 'large', slot }),
      })),
    ],
    [arrangement],
  );

  /** A head (bouquet-local) on screen: its centre and drop radius in viewport pixels. */
  const project = useCallback(
    (head: { x: number; y: number; z: number }) => {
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
      const centre = group.localToWorld(new THREE.Vector3(head.x, head.y, head.z));
      const edge = toScreen(centre.clone().addScaledVector(right, HEAD_RADIUS));
      const c = toScreen(centre);
      const headPx = Math.hypot(edge.x - c.x, edge.y - c.y);
      return { x: c.x, y: c.y, headPx, radius: Math.max(MIN_DROP_RADIUS_PX, headPx * 1.2) };
    },
    [camera, gl],
  );

  const findTarget = useCallback(
    (clientX: number, clientY: number, stemId: string | null): DropTarget | null => {
      let best: DropTarget | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const { target, head } of targets) {
        if (target.kind === 'stem' && target.stemId === stemId) continue;
        const at = project(head);
        if (!at) return null;
        const distance = Math.hypot(at.x - clientX, at.y - clientY);
        if (distance <= at.radius && distance < bestDistance) {
          best = target;
          bestDistance = distance;
        }
      }
      return best;
    },
    [project, targets],
  );

  // Every head the bouquet can have (all six slots, and the small layout) and the paper down to the
  // bow: the area a card counts as dropped "on the bouquet".
  const allHeads = useMemo(() => {
    const cone = CONE.large;
    return [
      ...SLOTS.map((slot) => headCentre({ size: 'large', slot })),
      ...SMALL_LAYOUTS[3].map((position) => headCentre({ size: 'small', position })),
      gatherPoint(cone),
      { x: -cone.mouthRadiusX, y: cone.mouthY, z: 0 },
      { x: cone.mouthRadiusX, y: cone.mouthY, z: 0 },
    ];
  }, []);
  const bouquetArea = useCallback(() => {
    const points = allHeads.map(project);
    if (points.some((pt) => pt === null)) return null;
    const pts = points as NonNullable<(typeof points)[number]>[];
    const pad = Math.max(...pts.map((pt) => pt.headPx)) * BOUQUET_PADDING_RADII;
    return {
      left: Math.min(...pts.map((pt) => pt.x)) - pad,
      right: Math.max(...pts.map((pt) => pt.x)) + pad,
      top: Math.min(...pts.map((pt) => pt.y)) - pad,
      bottom: Math.max(...pts.map((pt) => pt.y)) + pad,
    };
  }, [allHeads, project]);

  /** What a card let go here would land on (useCardDrag): a stem, an empty slot, the bouquet. */
  const cardTargetAt = useCallback(
    (x: number, y: number): CardDropTarget | null => {
      const exact = findTarget(x, y, null);
      if (exact) return exact;
      const area = bouquetArea();
      if (!area) return null;
      const inside = x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
      return inside ? { kind: 'bouquet' } : null;
    },
    [findTarget, bouquetArea],
  );
  useEffect(() => {
    setCardTargetAt(cardTargetAt);
    return () => setCardTargetAt(null);
  }, [cardTargetAt, setCardTargetAt]);

  // Development only: where the targets are on screen, for the e2e drag (window.__bbBouquetTargets).
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const w = window as { __bbBouquetTargets?: () => unknown };
    w.__bbBouquetTargets = () => {
      const area = bouquetArea();
      const bySlot = new Map(arrangement.placements.map((pl) => [pl.slot, pl]));
      return {
        bouquet: area && { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 },
        slots: SLOTS.map((slot) => {
          const placed = bySlot.get(slot);
          const at = project(headCentre(placed ? placed.spot : { size: 'large', slot }));
          return { slot, x: at?.x, y: at?.y, empty: !placed };
        }),
      };
    };
    return () => {
      delete w.__bbBouquetTargets;
    };
  }, [arrangement, bouquetArea, project]);

  // While a card is dragged: where it can go, and where it would land now.
  const cardTarget = cardDrag?.target ?? null;
  const landingSlot =
    cardTarget?.kind === 'slot'
      ? cardTarget.slot
      : cardTarget?.kind === 'bouquet'
        ? nextFreeSlot(stems)
        : null;
  const rings = useMemo(() => {
    if (!cardDrag) return [];
    // On a stem: a clear ring round the one it would replace (it glows too).
    const replaced =
      cardTarget?.kind === 'stem'
        ? arrangement.placements.find((pl) => pl.stemId === cardTarget.stemId)
        : undefined;
    const replaceRing = replaced
      ? [
          {
            key: `stem-${replaced.stemId}`,
            centre: new THREE.Vector3().copy(headCentre(replaced.spot)),
            radius: HEAD_RADIUS * 1.45,
            strong: true,
          },
        ]
      : [];
    if (arrangement.size === 'small') {
      // One ring round the small bouquet: a card goes to the next free slot.
      const heads = SMALL_LAYOUTS[3].map((position) => headCentre({ size: 'small', position }));
      const centre = new THREE.Vector3(
        heads.reduce((n, h) => n + h.x, 0) / heads.length,
        heads.reduce((n, h) => n + h.y, 0) / heads.length,
        heads.reduce((n, h) => n + h.z, 0) / heads.length,
      );
      const radius =
        Math.max(...heads.map((h) => centre.distanceTo(new THREE.Vector3(h.x, h.y, h.z)))) +
        HEAD_RADIUS * 1.6;
      return [
        { key: 'small', centre, radius, strong: cardTarget?.kind === 'bouquet' },
        ...replaceRing,
      ];
    }
    const slotRings = arrangement.emptySlots.map((slot) => {
      const h = headCentre({ size: 'large', slot });
      return {
        key: `slot-${slot}`,
        centre: new THREE.Vector3(h.x, h.y, h.z),
        radius: HEAD_RADIUS * 1.25,
        strong: slot === landingSlot,
      };
    });
    return [...slotRings, ...replaceRing];
  }, [cardDrag, arrangement, cardTarget, landingSlot]);
  const replacing = cardTarget?.kind === 'stem' ? cardTarget.stemId : null;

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
            selected={
              placement.stemId === selectedStemId ||
              placement.stemId === draggingId ||
              placement.stemId === replacing
            }
            hovered={hoverKey === `stem:${placement.stemId}` || placement.stemId === replacing}
            reducedMotion={reducedMotion}
            onLand={onLand}
            drag={drag}
          />
        );
      })}
      {arrangement.emptySlots.map((slot) => (
        <EmptySlotTarget key={`slot-${slot}`} slot={slot} />
      ))}
      {rings.length > 0 && <CardDropRings rings={rings} reducedMotion={reducedMotion} />}
      <Fillers
        placements={fillers}
        hoveredSlot={
          hoverKey?.startsWith('slot:') ? (Number(hoverKey.slice(5)) as SlotIndex) : null
        }
        reducedMotion={reducedMotion}
      />
    </group>
  );
}
