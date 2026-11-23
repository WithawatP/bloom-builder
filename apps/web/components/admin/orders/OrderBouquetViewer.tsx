'use client';

// Read-only 3D view of an ordered bouquet (admin order detail): the builder's own scene parts —
// the slot layout (arrangeBouquet / bouquet-layout), cloud, wrap, filler greenery, flower models,
// lights and shadows — with the colours stored on the order. Drag to turn, scroll/pinch to zoom a
// little; nothing can be edited. Loaded with next/dynamic only when the admin asks for it.
import { sceneColors, sceneLighting, type SlotIndex } from '@bloom-builder/shared';
import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { BASE_POLAR, CAMERA_FOV } from '@/components/builder/scene/camera-config';
import { fitDistance, TARGET } from '@/components/builder/scene/CameraRig';
import { Cloud, FootShadow, GroundShadow } from '@/components/builder/scene/CloudModel';
import { Fillers } from '@/components/builder/scene/Fillers';
import { FlowerModel } from '@/components/builder/scene/models/FlowerModel';
import { poseFor } from '@/components/builder/scene/poses';
import { toneMappingOf } from '@/components/builder/scene/SceneDebug';
import { BOUQUET_Y, SceneLights } from '@/components/builder/scene/SceneLights';
import { BouquetWrap } from '@/components/builder/scene/wrap/BouquetWrap';
import { fillerPlacements } from '@/lib/builder/fillers';
import { arrangeBouquet, bouquetSize } from '@/lib/builder/slots';
import type { BouquetStem } from '@/lib/builder/types';
import { useRef } from 'react';

export interface ViewerStem {
  flowerId: string;
  slot: SlotIndex;
  colorHex: string;
  /** Today's modelKey; null (flower gone) draws a generic placeholder. */
  modelKey: string | null;
}

function Bouquet({
  stems,
  paperHex,
  ribbonHex,
}: {
  stems: ViewerStem[];
  paperHex: string;
  ribbonHex: string;
}) {
  const drift = useRef<THREE.Group>(null);
  const builderStems: BouquetStem[] = stems.map((s, i) => ({
    id: `s${i}`,
    flowerId: s.flowerId,
    slot: s.slot,
  }));
  const arrangement = arrangeBouquet(builderStems);
  const fillers = fillerPlacements(builderStems);
  const size = bouquetSize(builderStems.length);
  const byId = new Map(stems.map((s, i) => [`s${i}`, s]));
  return (
    <>
      <group ref={drift}>
        <Cloud />
        <group position={[0, BOUQUET_Y, 0]}>
          <BouquetWrap size={size} paperColor={paperHex} ribbonColor={ribbonHex} reducedMotion />
          {arrangement.placements.map((p) => {
            const stem = byId.get(p.stemId);
            if (!stem) return null;
            const pose = poseFor(p.spot);
            return (
              <group key={p.stemId} position={pose.position} quaternion={pose.quaternion}>
                <FlowerModel modelKey={stem.modelKey ?? 'generic'} colorHex={stem.colorHex} />
              </group>
            );
          })}
          <Fillers placements={fillers} hoveredSlot={null} reducedMotion />
        </group>
        <FootShadow size={size} dragging={false} />
      </group>
      <GroundShadow drift={drift} />
    </>
  );
}

export default function OrderBouquetViewer({
  stems,
  paperHex,
  ribbonHex,
  label,
}: {
  stems: ViewerStem[];
  paperHex: string;
  ribbonHex: string;
  label: string;
}) {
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
      style={{ touchAction: 'pan-y', cursor: 'grab' }}
    >
      <SceneLights mode="desktop" />
      <OrbitControls
        makeDefault
        target={TARGET}
        enablePan={false}
        minDistance={fitDistance(1) * 0.7}
        maxDistance={fitDistance(1) * 1.3}
        minPolarAngle={BASE_POLAR - 0.5}
        maxPolarAngle={BASE_POLAR + 0.2}
      />
      <Bouquet stems={stems} paperHex={paperHex} ribbonHex={ribbonHex} />
    </Canvas>
  );
}
