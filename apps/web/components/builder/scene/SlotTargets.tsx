'use client';

import { themeColors, themeMotion } from '@bloom-builder/shared';
import { Billboard } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { HEAD_RADIUS, headCentre } from '@/lib/builder/bouquet-layout';
import { type SlotIndex } from '@/lib/builder/slots';
import { playSound } from '@/lib/sound/engine';
import { builderActions } from '@/stores/builder-actions';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { setCursor } from './stem-motion';

/** Invisible target over an empty slot's head: tap = move the selected stem there. */
const emptySlotTarget = new THREE.SphereGeometry(HEAD_RADIUS, 8, 6);

export function EmptySlotTarget({ slot }: { slot: SlotIndex }) {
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
export function CardDropRings({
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
