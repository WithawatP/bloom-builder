// Demo catalog for `pnpm --filter api seed`. Prices are integer satang (20–80 THB per stem).
import type { DeliveryProvince, OptionType } from '@bloom-builder/shared';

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

export const SEED_FLOWERS: SeedFlower[] = [
  {
    slug: 'rose-red',
    name: { th: 'กุหลาบแดง', en: 'Red rose' },
    description: {
      th: 'กุหลาบแดงก้านยาว สื่อถึงความรัก',
      en: 'Long-stem red rose, the classic for love',
    },
    pricePerStemSatang: 6_000,
    colorHex: '#c8102e',
    modelKey: 'rose_red',
  },
  {
    slug: 'rose-pink',
    name: { th: 'กุหลาบชมพู', en: 'Pink rose' },
    description: { th: 'กุหลาบสีชมพูอ่อนหวาน', en: 'Soft pink rose' },
    pricePerStemSatang: 5_500,
    colorHex: '#f4a6b8',
    modelKey: 'rose_pink',
  },
  {
    slug: 'tulip-yellow',
    name: { th: 'ทิวลิปเหลือง', en: 'Yellow tulip' },
    description: { th: 'ทิวลิปนำเข้าสีเหลืองสดใส', en: 'Bright imported yellow tulip' },
    pricePerStemSatang: 8_000,
    colorHex: '#f5c518',
    modelKey: 'tulip_yellow',
    soldOut: true,
  },
  {
    slug: 'sunflower',
    name: { th: 'ทานตะวัน', en: 'Sunflower' },
    description: { th: 'ทานตะวันดอกใหญ่ สดชื่น', en: 'Big cheerful sunflower' },
    pricePerStemSatang: 4_500,
    colorHex: '#f2a900',
    modelKey: 'sunflower',
  },
  {
    slug: 'lily-white',
    name: { th: 'ลิลลี่ขาว', en: 'White lily' },
    description: { th: 'ลิลลี่สีขาว กลิ่นหอมอ่อน ๆ', en: 'Fragrant white lily' },
    pricePerStemSatang: 7_000,
    colorHex: '#f5f2e8',
    modelKey: 'lily_white',
  },
  {
    slug: 'carnation-pink',
    name: { th: 'คาร์เนชันชมพู', en: 'Pink carnation' },
    description: { th: 'คาร์เนชันกลีบหยัก อยู่ได้นาน', en: 'Ruffled, long-lasting carnation' },
    pricePerStemSatang: 3_000,
    colorHex: '#e87ea1',
    modelKey: 'carnation_pink',
  },
  {
    slug: 'lavender',
    name: { th: 'ลาเวนเดอร์', en: 'Lavender' },
    description: { th: 'ช่อลาเวนเดอร์สีม่วงพาสเทล', en: 'Pastel purple lavender sprig' },
    pricePerStemSatang: 2_500,
    colorHex: '#9b7fc4',
    modelKey: 'lavender',
  },
  {
    slug: 'baby-breath',
    name: { th: 'ยิปโซ', en: "Baby's breath" },
    description: { th: 'ดอกเล็กสีขาวสำหรับแซมช่อ', en: 'Tiny white filler flowers' },
    pricePerStemSatang: 2_000,
    colorHex: '#fafafa',
    modelKey: 'baby_breath',
  },
];

export interface SeedLot {
  /** Days relative to today (Asia/Bangkok). */
  receivedDaysAgo: number;
  expiresInDays: number;
  quantityReceived: number;
  quantityRemaining: number;
}

/** Several dated lots per flower: near-expiry (good until tomorrow), fresh, and already expired. */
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
    { receivedDaysAgo: 4, expiresInDays: 1, quantityReceived: base, quantityRemaining: base },
    {
      receivedDaysAgo: 1,
      expiresInDays: 6,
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

export const SEED_OPTIONS: SeedOption[] = [
  { type: 'paper', name: { th: 'ครีม', en: 'Cream' }, colorHex: '#f9f6f0', priceSatang: 3_000 },
  { type: 'paper', name: { th: 'ชมพูอ่อน', en: 'Blush' }, colorHex: '#f4c7c3', priceSatang: 3_500 },
  { type: 'paper', name: { th: 'เขียวเสจ', en: 'Sage' }, colorHex: '#b5c4b1', priceSatang: 3_500 },
  { type: 'paper', name: { th: 'คราฟต์', en: 'Kraft' }, colorHex: '#c8a27a', priceSatang: 2_500 },
  {
    type: 'paper',
    name: { th: 'เทาเข้ม', en: 'Charcoal' },
    colorHex: '#4a4a4a',
    priceSatang: 4_000,
  },
  {
    type: 'ribbon',
    name: { th: 'ซาตินงาช้าง', en: 'Ivory satin' },
    colorHex: '#fffff0',
    priceSatang: 2_000,
  },
  {
    type: 'ribbon',
    name: { th: 'ชมพูหม่น', en: 'Dusty rose' },
    colorHex: '#c08081',
    priceSatang: 2_000,
  },
  {
    type: 'ribbon',
    name: { th: 'เขียวมะกอก', en: 'Olive' },
    colorHex: '#586158',
    priceSatang: 2_000,
  },
  { type: 'ribbon', name: { th: 'ทอง', en: 'Gold' }, colorHex: '#d4af37', priceSatang: 2_500 },
  {
    type: 'ribbon',
    name: { th: 'เบอร์กันดี', en: 'Burgundy' },
    colorHex: '#8f4748',
    priceSatang: 2_500,
  },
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
