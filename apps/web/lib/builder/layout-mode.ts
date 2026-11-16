// Builder layout by viewport width AND orientation (docs/SPEC.md §6 "Layout"), so iPads get the
// tablet layout in portrait however wide they are:
// - desktop: ≥ 1024px wide in landscape
// - tablet:  768–1366px portrait, 768–1023px landscape (and wider portrait screens)
// - mobile:  < 768px
// The camera mode and the stem counter follow the same layout. The CSS side is the `desk:` custom
// variant in app/globals.css (same query; layout-mode.test.ts keeps them in sync).

export type LayoutMode = 'mobile' | 'tablet' | 'desktop';

export const TABLET_MIN_WIDTH = 768;
export const DESKTOP_MIN_WIDTH = 1024;

export const DESKTOP_LAYOUT_QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px) and (orientation: landscape)`;
export const TABLET_UP_QUERY = `(min-width: ${TABLET_MIN_WIDTH}px)`;

/** CSS `orientation: landscape` = wider than tall (a square viewport is portrait). */
export function layoutModeFor(width: number, height: number): LayoutMode {
  if (width < TABLET_MIN_WIDTH) return 'mobile';
  if (width >= DESKTOP_MIN_WIDTH && width > height) return 'desktop';
  return 'tablet';
}
