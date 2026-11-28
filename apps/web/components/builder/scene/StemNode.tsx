'use client';

import { type CatalogFlower, sceneLighting } from '@bloom-builder/shared';
import { type ThreeEvent, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { playSound } from '@/lib/sound/engine';
import { builderActions, type DropTarget } from '@/stores/builder-actions';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { TARGET as CAMERA_TARGET } from './CameraRig';
import { FlowerModel } from './models/FlowerModel';
import { type Pose } from './poses';
import {
  DRAG_THRESHOLD_PX,
  SELECTED_SCALE,
  HOVER_SCALE,
  UP,
  highlight,
  black,
  setCursor,
  setOrbitEnabled,
  eachMaterial,
  bezier,
  useGlide,
} from './stem-motion';

export interface DragApi {
  findTarget: (clientX: number, clientY: number, stemId: string) => DropTarget | null;
  setHover: (target: DropTarget | null) => void;
  setDragging: (stemId: string | null) => void;
}

export const targetKey = (target: DropTarget | null) =>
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

export function StemNode({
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
