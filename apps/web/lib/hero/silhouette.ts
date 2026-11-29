// Where the bouquet stands in the desktop hero (#11): measured from the wide stills by
// scripts/hero-silhouette.mjs (silhouette.json, still pixels). The still is drawn `object-cover` in
// the stage and the scene matches it, so a still pixel maps to the stage the same way for both.
import type { Point, Rect } from './curly-arrow';
import silhouette from './silhouette.json';

/** The arrow's tip stops this far (px) short of the bouquet: almost touching it. */
const TIP_GAP_PX = 16;

/**
 * The cloud's right edge, from the middle of the stage, as a fraction of the stage height (the
 * bouquet and cloud are fitted to the height). The desktop layout puts it on the content's edge.
 */
export const HERO_CLOUD_RIGHT = (silhouette.cloudRight - silhouette.width / 2) / silhouette.height;

/** A point of the still, in the stage's pixels (`object-cover`: scaled to cover, centred). */
export function stillToStage(point: Point, stage: Rect): Point {
  const width = stage.right - stage.left;
  const height = stage.bottom - stage.top;
  const k = Math.max(width / silhouette.width, height / silhouette.height);
  return {
    x: stage.left + width / 2 + (point.x - silhouette.width / 2) * k,
    y: stage.top + height / 2 + (point.y - silhouette.height / 2) * k,
  };
}

/** Where the arrow points: just left of the bouquet, at the flowers and the mouth of the paper. */
export function heroArrowTip(stage: Rect): Point {
  const edge = stillToStage(silhouette.tip, stage);
  return { x: edge.x - TIP_GAP_PX, y: edge.y };
}
