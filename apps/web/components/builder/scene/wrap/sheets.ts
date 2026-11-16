// Paper sheets of the two bouquet wraps (docs/SPEC.md §6 "รูปทรงช่อ"). Angles are radians round
// the bouquet: 0 = front (facing the default camera), π = back. Pure data so the coverage rule
// (no gap to see through from any side) is unit-tested.
import { CONE, type ConeShape } from '@/lib/builder/bouquet-layout';

export interface SheetSpec {
  /** Angle range the sheet wraps (to > from; may go past 2π). */
  from: number;
  to: number;
  /** Extra radius so overlapping sheets never z-fight; outer sheets are larger. */
  inset: number;
  /** Extra radius added gradually from `from` to `to` (a rolled sheet spirals over itself). */
  spiral: number;
  /** Extra height of this sheet's edge. */
  lift: number;
  /** Petal-like points along the top edge (0 = plain edge). */
  tips: number;
  /** Shade of the outside relative to the paper colour, so the layers read apart. */
  tone: number;
}

export interface WrapSpec {
  cone: ConeShape;
  sheets: readonly SheetSpec[];
}

const PI = Math.PI;
/** Shade of the inside of the paper relative to its colour (procedural wrap and `PaperInner`). */
export const PAPER_INNER_TONE = 0.8;
/** The back sheet's edge rises to the backdrop height (points included). */
const BACK_LIFT =
  CONE.large.backdropY - (CONE.large.mouthY + CONE.large.backLift) - CONE.large.tipHeight;

export const WRAPS: Readonly<Record<'large' | 'small', WrapSpec>> = {
  // Three overlapping sheets: the tall one behind, then the left and right sheets crossing in
  // front (the right one on top).
  large: {
    cone: CONE.large,
    sheets: [
      { from: PI - 1.9, to: PI + 1.9, inset: 0, spiral: 0, lift: BACK_LIFT, tips: 4, tone: 0.95 },
      { from: -PI * 0.95, to: 0.35, inset: 0.005, spiral: 0, lift: 0, tips: 3, tone: 1 },
      { from: -0.35, to: PI * 0.95, inset: 0.009, spiral: 0, lift: -0.006, tips: 3, tone: 0.97 },
    ],
  },
  // One sheet rolled into a narrow cone, overlapping itself at the back-left seam.
  small: {
    cone: CONE.small,
    sheets: [
      { from: -2.4, to: -2.4 + 2 * PI + 0.4, inset: 0, spiral: 0.004, lift: 0, tips: 0, tone: 1 },
    ],
  },
};

/**
 * How deep (radians) `angle` lies inside the sheet that covers it best; −∞ = a gap. At least m
 * everywhere means neighbouring sheets overlap by at least 2m.
 */
export function coverageAt(wrap: WrapSpec, angle: number): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const sheet of wrap.sheets) {
    for (let k = -2; k <= 2; k++) {
      const a = angle + k * 2 * PI;
      if (a >= sheet.from && a <= sheet.to) {
        best = Math.max(best, Math.min(a - sheet.from, sheet.to - a));
      }
    }
  }
  return best;
}
