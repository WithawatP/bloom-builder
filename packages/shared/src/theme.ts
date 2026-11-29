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

/**
 * Facet shades of the manydokk logo (DESIGN.md §2 "สีโลโก้"): light → mid → dark per tulip and
 * leaf, like folded paper. Logo files only (public/brand, favicon, email image), never UI colours.
 * globals.css has them as `--color-logo-<name>`.
 */
export const logoColors = {
  'salmon-light': '#f3b7a3',
  salmon: themeColors.salmon,
  'salmon-dark': '#df876d',
  'sky-light': '#a9c1e3',
  sky: themeColors.sky,
  'sky-dark': '#6f97cd',
  /** Deeper than the `peach` token, which all but vanishes on the cream background. */
  'peach-light': '#fadcc7',
  peach: '#f5c9ad',
  'peach-dark': '#ecb091',
  'leaf-light': '#a4a65c',
  leaf: themeColors.olive,
  'leaf-dark': '#72762f',
  stem: '#aba86b',
} as const;
export type LogoColor = keyof typeof logoColors;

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

/**
 * Motion tokens (DESIGN.md §8 "Motion tokens", M5.4). Durations in ms; `ease` is the default
 * curve of every animation that does not name its own. globals.css has the same values as
 * `--motion-<name>` / `--ease-soft` / `--ease-petals` / `--ease-spring` / `--ease-out` /
 * `--press-scale` (app/theme.test.ts).
 */
export const themeMotion = {
  ease: [0.2, 0.8, 0.2, 1],
  petalsEase: [0.2, 0.8, 0.4, 1],
  /** `--ease-spring` (M5.4 polish): a soft spring that overshoots ~6.6% once (pops, releases). */
  springEase: [0.34, 1.45, 0.64, 1],
  /** `--ease-out` (M5.4 polish): fades and exits. */
  outEase: [0.22, 1, 0.36, 1],
  durationMs: {
    /** Press-in: the control sinks at once. */
    press: 90,
    /** Spring back, hover lift, pop-ups opening, indicators sliding. */
    spring: 340,
    /** Pop-ups closing (faster than opening). */
    exit: 160,
    /** The only motion left under prefers-reduced-motion: a short fade. */
    fade: 120,
    /** Between the rows of an opening dropdown. */
    stagger: 24,
    fast: 200,
    sheet: 280,
    'ring-breathe': 1600,
    bounce: 420,
    count: 450,
    petals: 2200,
    'count-up': 900,
    chart: 700,
    /** (#11) The desktop hero's curly arrow drawing itself (ease-out). */
    'arrow-draw': 1800,
    /** (#11) One beat of the arrow tip's nudge (forward and back, then still). */
    'arrow-nudge': 2800,
  },
  pressScale: 0.96,
  /** The drop ring grows to this scale and back once per `ring-breathe`. */
  ringBreatheScale: 1.08,
  /** Ring line width as a share of its radius (M5.4: half of the former 0.16). */
  ringWidth: 0.08,
  /** Bouquet landing squash: x/z grow, y shrinks, then a small stretch. */
  bounceSquash: { xz: 1.03, y: 0.96, stretchY: 1.02 },
  /** Petals in one burst, by screen width: `phone` at `phoneWidth` up to `desktop` from `desktopWidth`. */
  petalCount: { phone: 20, desktop: 36, phoneWidth: 375, desktopWidth: 1280 },
  /** Delay between bars of a chart. */
  chartStaggerMs: 12,
  /** How far the hero arrow's tip nudges forward (px). */
  arrowNudgePx: 4,
} as const;
export type MotionToken = keyof typeof themeMotion.durationMs;

/** 3D scene colours (DESIGN.md §7). The clear colour must equal the page background. */
export const sceneColors = {
  clear: themeColors.background,
  pedestalTop: '#fdfaf5',
  pedestalBottom: '#efe5d6',
  /** Hemisphere: a neutral white sky over a light warm-grey floor (studio bounce, never brown). */
  hemisphereSky: '#f5f6f7',
  hemisphereGround: '#dedad5',
  /** Key light: almost white, a touch warm, from above the front-left. */
  directional: '#fff8f2',
  /** Fill light: soft and neutral, from the other side, so the shaded faces stay light grey. */
  fill: '#f1f0ee',
  /** Blob shadows (under the cloud, under the bouquet's foot): warm grey, faint and soft. */
  contactShadow: '#7a6b5e',
  foliage: '#7d8f6e',
  foliageLight: '#8a9b7b',
  foliageShadow: '#6e8060',
  soldOut: '#bdb6ab',
  /**
   * Filler greenery (free decoration round the heads, DESIGN.md §7): fixed colours per kind,
   * set on the models' Leaf / Stem materials.
   */
  filler: {
    /** Silver-dollar eucalyptus: blue-grey green coins on a warm grey-brown stem. */
    eucalyptus: { leaf: '#8fa59c', stem: '#857a6c' },
    /** Fern: fresh green, kept under 60% saturation. */
    fern: { leaf: '#6f9a4f', stem: '#5f8545' },
    /** Dusty miller: silver sage, dark enough to read on white paper. */
    dustymiller: { leaf: '#aab4a6', stem: '#98a394' },
  },
} as const;

/**
 * Lights and contact shadows of the scene (DESIGN.md §7): soft studio light. A near-white key
 * from above the front-left so the low-poly facets still step through clear tones, a strong
 * neutral hemisphere (low contrast, light shadows) and a faint fill from the back-right.
 * Rendered with Khronos PBR Neutral tone mapping: colours keep their hue (no orange drift as with
 * ACES or clipping without tone mapping) and highlights roll off instead of burning to white.
 * Positions are directions (scene units).
 */
export const sceneLighting = {
  toneMapping: 'neutral',
  exposure: 1.1,
  hemisphereIntensity: 0.8,
  keyIntensity: 1.12,
  keyPosition: [-1.4, 1.5, 1.5],
  fillIntensity: 0.18,
  fillPosition: [1.6, 0.6, -1.2],
  /**
   * Real-time shadow of the key light, on the bouquet only (the flowers and greenery cast; they and
   * the paper receive): its camera fits the bouquet, PCF filtered with a radius for soft edges,
   * and only `intensity` of the key light is taken away, so a shadow stays a see-through warm grey
   * (the hemisphere and fill still light it), never black.
   */
  shadow: {
    mapSize: 1024,
    /** The mobile layout's map (the same unless phones run under 50 fps). */
    mapSizeMobile: 512,
    radius: 4,
    intensity: 0.55,
    bias: -0.0004,
    normalBias: 0.0015,
    /** Half the width/height of the shadow camera round the bouquet (scene units). */
    extent: 0.34,
  },
  /**
   * The cloud's soft oval shadow on the page (a blob texture, the cloud floating `gap` above):
   * `shrink` = how much smaller and fainter it gets at the top of the drift.
   */
  groundShadow: { width: 0.44, depth: 0.3, opacity: 0.34, gap: 0.025, shrink: 0.06 },
  /**
   * Small soft blob where the bottom of the bouquet stands on the cloud (the same blob texture as
   * the ground shadow), per bouquet size: width × depth, a little darker while a stem is dragged.
   */
  footShadow: {
    large: { width: 0.085, depth: 0.065 },
    small: { width: 0.05, depth: 0.04 },
    opacity: 0.32,
    dragBoost: 0.08,
  },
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
    /** Lily anthers (fixed Center colour of the model): the theme's `price` rust. */
    lilyAnther: '#8a4527',
    hydrangea: '#b9c3d6',
    /** M6.5: ivory with a hint of green, apart from the warm cream of the lily and white tulip. */
    roseWhite: '#f1efe6',
    /** M6.5: sunflower yellow, softened (HSV saturation 60%). */
    sunflower: '#f0c460',
    /** M6.5: the seed disc (fixed Center colour), lighter than ink so the AO still reads. */
    sunflowerCenter: '#6b4a2e',
    /** M6.5: cool pink, apart from the peachy pink rose. */
    carnation: '#e595a6',
    /** M6.5: baby's breath, soft white. */
    gypsophila: '#f8f5ee',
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
    /** Light leaf green (M6.4, replaces olive): clear of the sage foliage and the fern greenery. */
    green: '#6fb07a',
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
