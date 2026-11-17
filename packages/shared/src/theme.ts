// "Cloud Cream" design tokens. Source: DESIGN.md §2, §4, §5, §7, §11.
//
// One source of values for code that cannot read the Tailwind theme — the 3D scene
// (react-three-fiber materials, clear colour, lights) and inline SVG illustrations.
// apps/web/app/globals.css repeats the CSS-side values; apps/web/app/theme.test.ts fails
// when the two drift apart. To change a value, change DESIGN.md first, then both files.

/** UI colour tokens (DESIGN.md §2). Keys match the Tailwind colour names (`bg-cloud-2`, ...). */
export const themeColors = {
  background: '#f3ece1',
  cloud: '#fdfaf5',
  'cloud-2': '#f8f2e9',
  ink: '#4a3226',
  muted: '#6e5747',
  line: '#e6dccd',
  olive: '#8b8f3c',
  'olive-text': '#5f6326',
  salmon: '#e9a593',
  sky: '#8eaedb',
  peach: '#f7e3d4',
  price: '#8a4527',
  danger: '#9a4a36',
} as const;
export type ThemeColor = keyof typeof themeColors;

/** Warm-brown shadows; never black (DESIGN.md §4). `lift` is the white top-edge highlight. */
export const themeShadows = {
  sm: '0 1px 2px rgba(110,80,50,.07), 0 6px 14px rgba(110,80,50,.10)',
  md: '0 1px 3px rgba(110,80,50,.07), 0 10px 22px rgba(110,80,50,.11), 0 22px 40px rgba(110,80,50,.06)',
  lg: '0 2px 4px rgba(110,80,50,.07), 0 14px 28px rgba(110,80,50,.13), 0 30px 54px rgba(110,80,50,.07)',
  lift: 'inset 0 1px 0 rgba(255,255,255,.9)',
} as const;

/** Corner radii in px (DESIGN.md §5). */
export const themeRadii = {
  tile: 26,
  card: 28,
  sheet: 32,
  panel: 36,
  field: 16,
} as const;

/** 3D scene colours (DESIGN.md §7). The clear colour must equal the page background. */
export const sceneColors = {
  clear: themeColors.background,
  pedestalTop: '#fdfaf5',
  pedestalBottom: '#efe5d6',
  hemisphereSky: '#fff6ea',
  hemisphereGround: '#e3d6c3',
  /** Key light: warm, from above the front-left. */
  directional: '#fff1df',
  /** Fill light: soft and neutral, from the other side, so the shaded faces never go black. */
  fill: '#eee7df',
  contactShadow: '#6e5030',
  foliage: '#7d8f6e',
  foliageLight: '#8a9b7b',
  foliageShadow: '#6e8060',
  soldOut: '#bdb6ab',
} as const;

/**
 * Lights and contact shadows of the scene (DESIGN.md §7): a directional key light from above the
 * front-left so the low-poly facets step through clear tones, a soft fill from the back-right and
 * a low hemisphere so shaded faces stay readable. Positions are directions (scene units).
 */
export const sceneLighting = {
  hemisphereIntensity: 0.95,
  keyIntensity: 1.75,
  keyPosition: [-1.4, 1.5, 1.5],
  fillIntensity: 0.5,
  fillPosition: [1.6, 0.6, -1.2],
  contactShadowOpacity: 0.55,
  contactShadowBlur: 3.5,
  /** Width of the shadow under the bouquet (on the cloud) and under the cloud. */
  contactShadowScale: 0.44,
  pedestalShadowScale: 0.6,
  soldOutOpacity: 0.45,
  dragLift: 0.03,
} as const;

/**
 * Default catalogue colours (DESIGN.md §7). These are seed values only — the real colour of a
 * flower/paper/ribbon is catalogue data (`colorHex`) that admins can change.
 */
export const seedPalette = {
  flowers: {
    rosePink: '#e2a49c',
    roseRed: '#c4706a',
    peony: '#f2d0c4',
    tulip: '#f0b58f',
    tulipWhite: '#f4ece0',
    daisy: '#fffaf0',
    daisyCenter: '#dcb24f',
    lily: '#f6efe4',
    hydrangea: '#b9c3d6',
  },
  papers: {
    blush: '#efc2b3',
    kraft: '#d8bf9f',
    cream: '#f1e8d8',
    sage: '#a9b5a2',
    mist: '#cfcfcb',
    /** Soft white, never pure white (the folds and AO must still read). */
    white: '#f7f3ec',
    /** Warm brown charcoal, light enough that the folds and AO still show. */
    black: '#4a403a',
    /** Muted rose red, deeper than the red rose so red heads stand out. */
    red: '#a9534f',
    /** Cool pink, clearly apart from the peachy blush. */
    pink: '#e2a5b7',
    sky: '#bccfe4',
  },
  ribbons: {
    olive: '#8b8f3c',
    salmon: '#e9a593',
    sky: '#8eaedb',
    cream: '#efe4cf',
    cocoa: '#7d6455',
    white: '#f6f2ea',
    black: '#3f3631',
    red: '#a3484a',
    pink: '#dc98ad',
  },
} as const;
