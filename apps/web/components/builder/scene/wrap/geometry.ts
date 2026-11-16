// Procedural paper sheet: a band round the bouquet following the cone profile of
// lib/builder/bouquet-layout.ts (tail → pinched neck → flared mouth), with a slanted top edge that
// rises at the back and ends in petal-like points. Flat shaded by the material.
import * as THREE from 'three';
import { innerRadiusAt, mouthHeightAt, type ConeShape } from '@/lib/builder/bouquet-layout';
import type { SheetSpec } from './sheets';

/** Columns between two neighbouring points of the edge (2 = point, valley, point…). */
const COLUMNS_PER_TIP = 2;
const PLAIN_EDGE_COLUMNS = 18;

function edgeHeight(cone: ConeShape, sheet: SheetSpec, angle: number, column: number): number {
  const base = mouthHeightAt(cone, angle) + sheet.lift;
  // Odd columns are the points, even ones the valleys between them.
  return sheet.tips > 0 && column % 2 === 1 ? base + cone.tipHeight : base;
}

export function paperSheetGeometry(cone: ConeShape, sheet: SheetSpec): THREE.BufferGeometry {
  const columns =
    sheet.tips > 0
      ? sheet.tips * COLUMNS_PER_TIP
      : Math.max(4, Math.round(((sheet.to - sheet.from) / (2 * Math.PI)) * PLAIN_EDGE_COLUMNS));
  const positions: number[] = [];
  const indices: number[] = [];
  let rows = 0;

  for (let i = 0; i <= columns; i++) {
    const u = i / columns;
    const angle = sheet.from + u * (sheet.to - sheet.from);
    const top = edgeHeight(cone, sheet, angle, i);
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
