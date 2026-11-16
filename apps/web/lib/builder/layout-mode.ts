// Builder layout by viewport width AND orientation (docs/SPEC.md §6 "Layout"):
// - desktop: ≥ 1024px wide in landscape
// - mobile:  everything else — phones, and portrait iPads of every size
// The camera mode and the stem counter follow the same layout. The CSS side is the `desk:` custom
// variant in app/globals.css (same query; layout-mode.test.ts keeps them in sync); `md:` only
// scales the mobile layout up for wide screens.

export type LayoutMode = 'mobile' | 'desktop';

export const DESKTOP_MIN_WIDTH = 1024;

export const DESKTOP_LAYOUT_QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px) and (orientation: landscape)`;

/** CSS `orientation: landscape` = wider than tall (a square viewport is portrait). */
export function layoutModeFor(width: number, height: number): LayoutMode {
  return width >= DESKTOP_MIN_WIDTH && width > height ? 'desktop' : 'mobile';
}
