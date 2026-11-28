// The manydokk logo mark, drawn by hand (no tracing) after docs/design/refs/manydokk-logo.png:
// three faceted tulips — salmon in the middle, sky on the left, peach on the right — on stems that
// meet in one point at the bottom, between four leaves. Every facet is a polygon in a 240 × 240
// box (y down); `fill` names a colour of `logoColors` (packages/shared/src/theme.ts, DESIGN.md §2),
// light → dark facets give the folded-paper look of the 3D flowers.
//
// Read by scripts/brand-logos.mjs, which writes the SVG/PNG files (public/brand, app/icon.svg, …).

/** Drawing order: stems, leaves, then the heads on top (each head covers the top of its stem). */
export const MARK = [
  // ── Stems: thin, light olive, all ending at the bottom point (117, 229). ──
  {
    name: 'stem-sky',
    fill: 'stem',
    points: '61,132 67,131 118,228 113,229',
  },
  {
    name: 'stem-peach',
    fill: 'stem',
    points: '177,133 183,135 121,229 117,228',
  },
  {
    name: 'stem-salmon',
    fill: 'stem',
    points: '111,104 118,104 120,229 114,229',
  },

  // ── Leaves: a fold from tip to base, the upper face lighter. Gaps keep them off the stems. ──
  // Left low leaf, reaching out to the left under the sky tulip.
  {
    name: 'leaf-left-up',
    fill: 'leaf-light',
    points: '30,154 78,175 100,213 113,230 70,191',
  },
  {
    name: 'leaf-left-down',
    fill: 'leaf',
    points: '30,154 70,191 113,230 86,222 56,200',
  },
  // Left tall leaf, between the sky stem and the salmon stem.
  {
    name: 'leaf-inner-left-a',
    fill: 'leaf-light',
    points: '78,115 95,150 105,189 114,228 101,191 85,151',
  },
  {
    name: 'leaf-inner-left-b',
    fill: 'leaf-dark',
    points: '78,115 102,137 109,178 114,228 105,189 95,150',
  },
  // Right tall leaf, the tallest, leaning out to the right of the salmon stem.
  {
    name: 'leaf-inner-right-a',
    fill: 'leaf-light',
    points: '156,102 137,150 127,191 119,229 121,190 125,150',
  },
  {
    name: 'leaf-inner-right-b',
    fill: 'leaf',
    points: '156,102 154,140 142,184 119,229 127,191 137,150',
  },
  // Right low leaf, reaching out to the right under the peach tulip.
  {
    name: 'leaf-right-up',
    fill: 'leaf',
    points: '209,154 161,176 138,213 123,230 168,190',
  },
  {
    name: 'leaf-right-down',
    fill: 'leaf-dark',
    points: '209,154 168,190 123,230 150,215 177,199',
  },

  // ── Sky tulip (left): two petal tips with a notch, the lower half in shade. ──
  {
    name: 'sky-left',
    fill: 'sky-light',
    points: '8,103 27,75 48,90 27,135',
  },
  {
    name: 'sky-right',
    fill: 'sky',
    points: '48,90 57,74 77,104 27,135',
  },
  {
    name: 'sky-bottom',
    fill: 'sky-dark',
    points: '27,135 77,104 72,127 56,138',
  },

  // ── Salmon tulip (middle, the biggest): a back petal rising behind the cup. ──
  {
    name: 'salmon-back',
    fill: 'salmon-dark',
    points: '92,44 115,7 126,32 117,37',
  },
  {
    name: 'salmon-front',
    fill: 'salmon-light',
    points: '83,47 117,37 151,17 140,80 132,98',
  },
  {
    name: 'salmon-right',
    fill: 'salmon',
    points: '151,17 160,78 140,80',
  },
  {
    name: 'salmon-left',
    fill: 'salmon',
    points: '83,47 132,98 76,80',
  },
  {
    name: 'salmon-bottom-left',
    fill: 'salmon-dark',
    points: '76,80 132,98 128,108 110,110 90,96',
  },
  {
    name: 'salmon-bottom-right',
    fill: 'salmon-dark',
    points: '132,98 140,80 160,78 146,93 128,108',
  },

  // ── Peach tulip (right): a front cup with a small back petal on the right. ──
  {
    name: 'peach-back',
    fill: 'peach-dark',
    points: '215,98 221,93 233,103',
  },
  {
    name: 'peach-left',
    fill: 'peach',
    points: '158,102 179,71 191,81 193,103',
  },
  {
    name: 'peach-middle',
    fill: 'peach-light',
    points: '191,81 208,78 214,93 215,98 193,103',
  },
  {
    name: 'peach-right',
    fill: 'peach-light',
    points: '193,103 215,98 233,103 208,137',
  },
  {
    name: 'peach-bottom',
    fill: 'peach-dark',
    points: '158,102 193,103 208,137 186,138 168,125',
  },
];

/**
 * The favicon (16–32 px): the same three tulips with one facet split each and two leaves, so the
 * shapes still read when a facet is two pixels wide. Same box and colours as MARK.
 */
export const FAVICON = [
  {
    name: 'stem-sky',
    fill: 'stem',
    points: '58,128 68,126 121,228 111,229',
  },
  {
    name: 'stem-peach',
    fill: 'stem',
    points: '176,130 186,134 124,229 114,228',
  },
  {
    name: 'stem-salmon',
    fill: 'stem',
    points: '109,100 120,100 122,229 112,229',
  },
  {
    name: 'leaf-left',
    fill: 'leaf',
    points: '24,150 80,170 116,230 56,202',
  },
  {
    name: 'leaf-left-shade',
    fill: 'leaf-dark',
    points: '24,150 116,230 56,202',
  },
  {
    name: 'leaf-right',
    fill: 'leaf',
    points: '216,150 160,170 120,230 184,202',
  },
  {
    name: 'leaf-right-shade',
    fill: 'leaf-dark',
    points: '216,150 120,230 184,202',
  },
  {
    name: 'sky',
    fill: 'sky',
    points: '4,102 25,70 47,88 58,70 82,104 74,130 56,142 25,138',
  },
  {
    name: 'sky-shade',
    fill: 'sky-dark',
    points: '25,138 82,104 74,130 56,142',
  },
  {
    name: 'salmon',
    fill: 'salmon',
    points: '78,46 114,2 127,30 154,12 164,78 148,96 128,112 108,113 88,99 72,80',
  },
  {
    name: 'salmon-shade',
    fill: 'salmon-dark',
    points: '72,80 134,98 164,78 148,96 128,112 108,113 88,99',
  },
  {
    name: 'peach',
    fill: 'peach',
    points: '154,102 178,66 192,78 210,74 216,92 224,88 238,103 210,140 186,141 166,127',
  },
  {
    name: 'peach-shade',
    fill: 'peach-dark',
    points: '154,102 194,104 210,140 186,141 166,127',
  },
];
