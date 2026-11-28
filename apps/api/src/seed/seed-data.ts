// Demo catalog for `pnpm --filter api seed`. Prices are integer satang.
// Flowers, prices and order follow the builder frames in Figma (docs/design/builder-notes.md);
// colours come from the seed palette in DESIGN.md §7 (`seedPalette`), never typed hex.
import { type DeliveryProvince, type OptionType, seedPalette } from '@bloom-builder/shared';

export interface SeedFlower {
  slug: string;
  name: { th: string; en: string };
  description: { th: string; en: string };
  pricePerStemSatang: number;
  colorHex: string;
  modelKey: string;
  /** No sellable stock: one expired lot + one fully sold lot (tests "Sold Out"). */
  soldOut?: boolean;
}

const { flowers: palette } = seedPalette;

export const SEED_FLOWERS: SeedFlower[] = [
  {
    slug: 'rose-pink',
    name: { th: 'กุหลาบชมพู', en: 'Pink rose' },
    description: { th: 'กุหลาบสีชมพูอ่อนหวาน', en: 'Soft pink rose' },
    pricePerStemSatang: 4_500,
    colorHex: palette.rosePink,
    modelKey: 'rose_pink',
  },
  {
    slug: 'peony',
    name: { th: 'พีโอนี', en: 'Peony' },
    description: { th: 'พีโอนีกลีบซ้อน ฟูนุ่ม', en: 'Full, fluffy layered peony' },
    pricePerStemSatang: 8_000,
    colorHex: palette.peony,
    modelKey: 'peony',
  },
  {
    slug: 'tulip',
    name: { th: 'ทิวลิป', en: 'Tulip' },
    description: { th: 'ทิวลิปสีพีชอุ่น ๆ', en: 'Warm peach tulip' },
    pricePerStemSatang: 3_500,
    colorHex: palette.tulip,
    modelKey: 'tulip',
  },
  {
    slug: 'daisy',
    name: { th: 'เดซี่', en: 'Daisy' },
    description: { th: 'เดซี่ขาวเกสรเหลือง สดใส', en: 'Cheerful white daisy' },
    pricePerStemSatang: 2_000,
    colorHex: palette.daisy,
    modelKey: 'daisy',
  },
  {
    slug: 'lily',
    name: { th: 'ลิลลี่', en: 'Lily' },
    description: { th: 'ลิลลี่สีครีม กลิ่นหอมอ่อน ๆ', en: 'Fragrant cream lily' },
    pricePerStemSatang: 6_000,
    colorHex: palette.lily,
    modelKey: 'lily',
    soldOut: true,
  },
  {
    slug: 'hydrangea',
    name: { th: 'ไฮเดรนเยีย', en: 'Hydrangea' },
    description: { th: 'ไฮเดรนเยียช่อกลมสีฟ้าหม่น', en: 'Round dusty-blue hydrangea' },
    pricePerStemSatang: 7_000,
    colorHex: palette.hydrangea,
    modelKey: 'hydrangea',
  },
  {
    slug: 'rose-red',
    name: { th: 'กุหลาบแดง', en: 'Red rose' },
    description: {
      th: 'กุหลาบแดงก้านยาว สื่อถึงความรัก',
      en: 'Long-stem red rose, the classic for love',
    },
    pricePerStemSatang: 5_000,
    colorHex: palette.roseRed,
    modelKey: 'rose_red',
  },
  {
    slug: 'tulip-white',
    name: { th: 'ทิวลิปขาว', en: 'White tulip' },
    description: { th: 'ทิวลิปสีขาวนวล เรียบหรู', en: 'Elegant soft-white tulip' },
    pricePerStemSatang: 3_500,
    colorHex: palette.tulipWhite,
    modelKey: 'tulip_white',
  },
  // M6.5: prices from Thai market and shop sources, docs/catalog-sources.md.
  {
    slug: 'rose-white',
    name: { th: 'กุหลาบขาว', en: 'White rose' },
    description: {
      th: 'กุหลาบสีขาวงาช้าง บริสุทธิ์ เรียบง่าย',
      en: 'Ivory white rose, pure and simple',
    },
    pricePerStemSatang: 4_500,
    colorHex: palette.roseWhite,
    modelKey: 'rose_white',
  },
  {
    slug: 'sunflower',
    name: { th: 'ทานตะวัน', en: 'Sunflower' },
    description: {
      th: 'ทานตะวันดอกใหญ่ สีเหลืองสดใสเหมือนแดดเช้า',
      en: 'Big, bright sunflower, like morning sun',
    },
    pricePerStemSatang: 5_500,
    colorHex: palette.sunflower,
    modelKey: 'sunflower',
  },
  {
    slug: 'carnation',
    name: { th: 'คาร์เนชั่น', en: 'Carnation' },
    description: {
      th: 'คาร์เนชั่นสีชมพู กลีบหยักฟู สื่อถึงความรักและความห่วงใย',
      en: 'Pink carnation with ruffled petals, for love and care',
    },
    pricePerStemSatang: 2_500,
    colorHex: palette.carnation,
    modelKey: 'carnation',
  },
  {
    slug: 'gypsophila',
    name: { th: 'ยิปโซ', en: "Baby's breath" },
    description: {
      th: 'ช่อดอกจิ๋วสีขาวฟุ้งเหมือนเมฆ แซมช่อให้ดูนุ่ม',
      en: 'A cloud of tiny white flowers that softens any bouquet',
    },
    pricePerStemSatang: 4_000,
    colorHex: palette.gypsophila,
    modelKey: 'gypsophila',
  },
];

/**
 * Slugs an earlier version of this seed created. `--reset-catalog` removes them (and their lots)
 * so a development database ends up with exactly the current demo catalog.
 */
export const RETIRED_SEED_FLOWER_SLUGS = [
  'tulip-yellow',
  'lily-white',
  'carnation-pink',
  'lavender',
  'baby-breath',
] as const;

export interface SeedLot {
  /** Days relative to today (Asia/Bangkok). */
  receivedDaysAgo: number;
  expiresInDays: number;
  quantityReceived: number;
  quantityRemaining: number;
}

/**
 * Dated lots per flower, counted from the day the seed runs (Asia/Bangkok, M4.4): an old lot
 * (received 2 days ago, good for 3 more days) and a new one (received today, good for 7), so FIFO
 * across lots shows; plus a lot that expired yesterday with stems left (never sold). Lots are
 * written on insert only, so a database seeded earlier keeps its dates: top it up with
 * `pnpm --filter api restock`. The sold-out flower (lily) only has an expired and an empty lot.
 */
export function seedLotsFor(flower: SeedFlower, index: number): SeedLot[] {
  if (flower.soldOut) {
    return [
      { receivedDaysAgo: 9, expiresInDays: -2, quantityReceived: 20, quantityRemaining: 8 },
      { receivedDaysAgo: 3, expiresInDays: 4, quantityReceived: 15, quantityRemaining: 0 },
    ];
  }
  const base = 10 + index * 2;
  return [
    { receivedDaysAgo: 8, expiresInDays: -1, quantityReceived: base, quantityRemaining: 4 },
    { receivedDaysAgo: 2, expiresInDays: 3, quantityReceived: base, quantityRemaining: base },
    {
      receivedDaysAgo: 0,
      expiresInDays: 7,
      quantityReceived: base * 2,
      quantityRemaining: base * 2,
    },
  ];
}

export interface SeedOption {
  type: OptionType;
  name: { th: string; en: string };
  colorHex: string;
  priceSatang: number;
}

const { papers, ribbons } = seedPalette;

/**
 * Papers and ribbons from the DESIGN.md §7 palette. The first of each is the builder's default:
 * blush paper + green ribbon (green replaced the Figma olive in M6.4).
 */
export const SEED_OPTIONS: SeedOption[] = [
  { type: 'paper', name: { th: 'บลัช', en: 'Blush' }, colorHex: papers.blush, priceSatang: 3_500 },
  { type: 'paper', name: { th: 'คราฟต์', en: 'Kraft' }, colorHex: papers.kraft, priceSatang: 3_000 },
  { type: 'paper', name: { th: 'ครีม', en: 'Cream' }, colorHex: papers.cream, priceSatang: 3_500 },
  { type: 'paper', name: { th: 'ขาว', en: 'White' }, colorHex: papers.white, priceSatang: 3_500 },
  { type: 'paper', name: { th: 'ดำ', en: 'Black' }, colorHex: papers.black, priceSatang: 3_500 },
  { type: 'paper', name: { th: 'แดง', en: 'Red' }, colorHex: papers.red, priceSatang: 3_500 },
  { type: 'paper', name: { th: 'ชมพู', en: 'Pink' }, colorHex: papers.pink, priceSatang: 3_500 },
  { type: 'paper', name: { th: 'ฟ้า', en: 'Sky' }, colorHex: papers.sky, priceSatang: 3_500 },
  {
    type: 'ribbon',
    name: { th: 'เขียว', en: 'Green' },
    colorHex: ribbons.green,
    priceSatang: 2_500,
  },
  {
    type: 'ribbon',
    name: { th: 'แซลมอน', en: 'Salmon' },
    colorHex: ribbons.salmon,
    priceSatang: 2_500,
  },
  { type: 'ribbon', name: { th: 'ฟ้า', en: 'Sky' }, colorHex: ribbons.sky, priceSatang: 2_500 },
  { type: 'ribbon', name: { th: 'ขาว', en: 'White' }, colorHex: ribbons.white, priceSatang: 2_500 },
  { type: 'ribbon', name: { th: 'ดำ', en: 'Black' }, colorHex: ribbons.black, priceSatang: 2_500 },
  { type: 'ribbon', name: { th: 'แดง', en: 'Red' }, colorHex: ribbons.red, priceSatang: 2_500 },
  { type: 'ribbon', name: { th: 'ชมพู', en: 'Pink' }, colorHex: ribbons.pink, priceSatang: 2_500 },
];

/** Options (type + English name) an earlier version of this seed created; see `--reset-catalog`. */
export const RETIRED_SEED_OPTIONS: { type: OptionType; nameEn: string }[] = [
  { type: 'paper', nameEn: 'Sage' },
  { type: 'paper', nameEn: 'Charcoal' },
  { type: 'ribbon', nameEn: 'Ivory satin' },
  { type: 'ribbon', nameEn: 'Dusty rose' },
  { type: 'ribbon', nameEn: 'Gold' },
  { type: 'ribbon', nameEn: 'Burgundy' },
  { type: 'ribbon', nameEn: 'Olive' },
];

export const SEED_DELIVERY_ZONES: { province: DeliveryProvince; feeSatang: number }[] = [
  { province: 'bangkok', feeSatang: 10_000 },
  { province: 'pathum_thani', feeSatang: 15_000 },
];

export const SEED_CUSTOMER_ADDRESS = {
  label: 'บ้าน',
  recipientName: 'ลูกค้าตัวอย่าง',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok' as const,
  postcode: '10110',
  note: null,
  isDefault: true,
};
