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
import { type CatalogFlower } from '@bloom-builder/shared';
import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { type DropTarget } from '@/stores/builder-actions';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { Fillers } from './Fillers';
import { poseFor } from './poses';
import { MIN_DROP_RADIUS_PX } from './stem-motion';
import { type DragApi, targetKey, StemNode } from './StemNode';
import { EmptySlotTarget, CardDropRings } from './SlotTargets';

/** A card counts as over the bouquet within this many head radii around the heads (on screen). */
const BOUQUET_PADDING_RADII = 2.2;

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
