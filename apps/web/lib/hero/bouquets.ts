// Curated bouquets for the home page hero (M4.2). Pure data + helpers, unit-tested.
//
// Each one fills the 2-3-1 slots of a large bouquet (lib/builder/slots.ts) with seed flowers, all
// drawn with their Blender models since M6.5. They are drawn from
// static data (seed slugs and colours) so the hero needs no api call; "continue from this bouquet"
// matches them to the live catalog in the builder (heroToPreset).
import {
  type CatalogResponse,
  type Preset,
  type SlotIndex,
  seedPalette,
} from '@bloom-builder/shared';

export interface HeroFlower {
  /** Seed slug (also the stand-in flower id in the hero scene). */
  slug: string;
  modelKey: string;
  colorHex: string;
}

export const HERO_FLOWERS = {
  tulip: { slug: 'tulip', modelKey: 'tulip', colorHex: seedPalette.flowers.tulip },
  tulipWhite: {
    slug: 'tulip-white',
    modelKey: 'tulip_white',
    colorHex: seedPalette.flowers.tulipWhite,
  },
  rosePink: { slug: 'rose-pink', modelKey: 'rose_pink', colorHex: seedPalette.flowers.rosePink },
  roseRed: { slug: 'rose-red', modelKey: 'rose_red', colorHex: seedPalette.flowers.roseRed },
  peony: { slug: 'peony', modelKey: 'peony', colorHex: seedPalette.flowers.peony },
  daisy: { slug: 'daisy', modelKey: 'daisy', colorHex: seedPalette.flowers.daisy },
  hydrangea: { slug: 'hydrangea', modelKey: 'hydrangea', colorHex: seedPalette.flowers.hydrangea },
  roseWhite: {
    slug: 'rose-white',
    modelKey: 'rose_white',
    colorHex: seedPalette.flowers.roseWhite,
  },
  gypsophila: {
    slug: 'gypsophila',
    modelKey: 'gypsophila',
    colorHex: seedPalette.flowers.gypsophila,
  },
} as const satisfies Record<string, HeroFlower>;

export interface HeroBouquet {
  key: string;
  /** Slot → flower. Slots left out are filled with greenery by the scene. */
  stems: readonly { flower: HeroFlower; slot: SlotIndex }[];
  paperHex: string;
  ribbonHex: string;
}

const F = HERO_FLOWERS;

export const HERO_BOUQUETS = [
  {
    key: 'peach-tulips',
    stems: [
      { flower: F.tulip, slot: 0 },
      { flower: F.tulipWhite, slot: 1 },
      { flower: F.tulip, slot: 2 },
      { flower: F.tulipWhite, slot: 3 },
      { flower: F.tulip, slot: 4 },
      { flower: F.tulip, slot: 5 },
    ],
    paperHex: seedPalette.papers.kraft,
    ribbonHex: seedPalette.ribbons.green,
  },
  {
    key: 'tulips-and-roses',
    stems: [
      { flower: F.rosePink, slot: 0 },
      { flower: F.tulip, slot: 1 },
      { flower: F.tulip, slot: 2 },
      { flower: F.rosePink, slot: 3 },
      { flower: F.tulip, slot: 4 },
      { flower: F.daisy, slot: 5 },
    ],
    paperHex: seedPalette.papers.blush,
    ribbonHex: seedPalette.ribbons.white,
  },
  {
    key: 'white-garden',
    stems: [
      { flower: F.roseWhite, slot: 0 },
      { flower: F.tulipWhite, slot: 1 },
      { flower: F.gypsophila, slot: 2 },
      { flower: F.hydrangea, slot: 3 },
      { flower: F.gypsophila, slot: 4 },
      { flower: F.daisy, slot: 5 },
    ],
    paperHex: seedPalette.papers.black,
    ribbonHex: seedPalette.ribbons.white,
  },
  {
    key: 'sky-blue',
    stems: [
      { flower: F.tulipWhite, slot: 0 },
      { flower: F.tulip, slot: 1 },
      { flower: F.hydrangea, slot: 3 },
      { flower: F.tulipWhite, slot: 4 },
      { flower: F.hydrangea, slot: 5 },
    ],
    paperHex: seedPalette.papers.sky,
    ribbonHex: seedPalette.ribbons.white,
  },
  {
    key: 'red-tulips',
    stems: [
      { flower: F.roseRed, slot: 0 },
      { flower: F.tulip, slot: 1 },
      { flower: F.tulip, slot: 2 },
      { flower: F.peony, slot: 3 },
      { flower: F.roseRed, slot: 4 },
      { flower: F.tulip, slot: 5 },
    ],
    paperHex: seedPalette.papers.pink,
    ribbonHex: seedPalette.ribbons.red,
  },
] as const satisfies readonly HeroBouquet[];

export type HeroKey = (typeof HERO_BOUQUETS)[number]['key'];
export const HERO_KEYS: readonly HeroKey[] = HERO_BOUQUETS.map((b) => b.key);

export function isHeroKey(value: unknown): value is HeroKey {
  return typeof value === 'string' && (HERO_KEYS as readonly string[]).includes(value);
}

export function heroBouquet(key: HeroKey): HeroBouquet {
  return HERO_BOUQUETS.find((b) => b.key === key)!;
}

/** A bouquet at random (the home page's pick for new visits; server side). */
export function randomHeroKey(random: () => number = Math.random): HeroKey {
  return HERO_KEYS[Math.min(HERO_KEYS.length - 1, Math.floor(random() * HERO_KEYS.length))]!;
}

/** The bouquet after `key` ("shuffle" walks through all five, then starts again). */
export function nextHeroKey(key: HeroKey): HeroKey {
  return HERO_KEYS[(HERO_KEYS.indexOf(key) + 1) % HERO_KEYS.length]!;
}

/** Pre-rendered still of a bouquet (scripts/hero-stills.mjs), shown until the 3D scene is up. */
export function heroStillUrl(key: HeroKey): string {
  return `/hero/${key}.webp`;
}

/**
 * Size of the desktop stills (#11): 3:2, wider than the desktop stage ever is, so drawn with
 * `object-cover` it is cut at its (transparent) sides only and the bouquet matches the scene.
 */
export const HERO_WIDE_STILL = { width: 1800, height: 1200 } as const;

/** The desktop (≥ 1024px) still of a bouquet: same camera, 3:2 (scripts/hero-stills.mjs). */
export function heroWideStillUrl(key: HeroKey): string {
  return `/hero/${key}.wide.webp`;
}

/** sessionStorage key of the bouquet this visit shows (a reload keeps it). */
export const HERO_STORAGE_KEY = 'bb_hero_bouquet';

/**
 * The hero as a preset, for the builder's preset loader ("continue from this bouquet", /builder
 * ?hero=<key>): flowers by slug, paper and ribbon by colour (the first on sale when none matches).
 * A flower missing from the catalog keeps a stand-in id, so the loader reports it as skipped.
 */
export function heroToPreset(
  bouquet: HeroBouquet,
  catalog: Pick<CatalogResponse, 'flowers' | 'papers' | 'ribbons'>,
  name: string,
): Preset {
  const bySlug = new Map(catalog.flowers.map((f) => [f.slug, f.id]));
  const byColour = (options: CatalogResponse['papers'], hex: string) =>
    (options.find((o) => o.colorHex.toLowerCase() === hex.toLowerCase()) ?? options[0])?.id ?? '';
  const now = new Date().toISOString();
  return {
    id: `hero-${bouquet.key}`,
    name,
    stems: bouquet.stems.map((s) => ({
      flowerId: bySlug.get(s.flower.slug) ?? `missing-${s.flower.slug}`,
      slot: s.slot,
    })),
    paperId: byColour(catalog.papers, bouquet.paperHex),
    ribbonId: byColour(catalog.ribbons, bouquet.ribbonHex),
    availability: {
      status: 'ok',
      soldOutFlowers: [],
      paper: null,
      ribbon: null,
      priceSatang: null,
    },
    createdAt: now,
    updatedAt: now,
  };
}
