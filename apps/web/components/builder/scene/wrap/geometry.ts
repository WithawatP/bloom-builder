// Procedural paper sheet: a band round the bouquet following the cone profile of
// lib/builder/bouquet-layout.ts (tail → pinched neck → flared mouth), its top edge on
// mouthHeightAt() (a V in front, higher at the back). Flat shaded by the material.
import * as THREE from 'three';
import {
  edgeCorners,
  innerRadiusAt,
  mouthHeightAt,
  type ConeShape,
} from '@/lib/builder/bouquet-layout';
import type { SheetSpec } from './sheets';

/** Columns per full turn; every corner of the edge gets a column of its own too. */
const COLUMNS_PER_TURN = 36;

/** Angles of the sheet's columns, from `from` to `to`, with the edge's corners in between. */
function columnAngles(cone: ConeShape, sheet: SheetSpec): number[] {
  const span = sheet.to - sheet.from;
  const steps = Math.max(4, Math.round((span / (2 * Math.PI)) * COLUMNS_PER_TURN));
  const angles = Array.from({ length: steps + 1 }, (_, i) => sheet.from + (i / steps) * span);
  for (const corner of edgeCorners(cone)) {
    for (let k = -2; k <= 2; k++) {
      const a = corner.angle + k * 2 * Math.PI;
      if (a > sheet.from && a < sheet.to) angles.push(a);
    }
  }
  return angles.sort((p, q) => p - q);
}

export function paperSheetGeometry(cone: ConeShape, sheet: SheetSpec): THREE.BufferGeometry {
  const angles = columnAngles(cone, sheet);
  const columns = angles.length - 1;
  const positions: number[] = [];
  const indices: number[] = [];
  let rows = 0;

  for (let i = 0; i <= columns; i++) {
    const angle = angles[i]!;
    const u = (angle - sheet.from) / (sheet.to - sheet.from);
    const top = mouthHeightAt(cone, angle) + sheet.lift;
    // Rows: bottom, neck (the pinch stays sharp), halfway up, the edge.
    const heights =
      cone.neckY > cone.bottomY
        ? [cone.bottomY, cone.neckY, (cone.neckY + top) / 2, top]
        : [cone.bottomY, cone.bottomY + (top - cone.bottomY) * 0.45, top];
    rows = heights.length;
    for (const y of heights) {
      const r = innerRadiusAt(cone, y, angle) + sheet.inset + sheet.spiral * u;
      positions.push(Math.sin(angle) * r, y, Math.cos(angle) * r);
    }
  }
  // Counter-clockwise seen from outside, so FrontSide is the outside of the paper.
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j;
      const b = (i + 1) * rows + j;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
