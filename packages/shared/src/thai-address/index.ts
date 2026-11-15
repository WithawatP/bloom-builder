// Bangkok + Pathum Thani administrative areas, bundled (no external API at runtime).
// Source: kongvut/thai-province-data v3.1.0 (MIT, see ./LICENSE); regenerate with
// packages/shared/scripts/build-thai-address.mjs. Thai names include their prefix (เขต/แขวง,
// อำเภอ/ตำบล) and are what gets stored on an address; English names are for display only.
//
// Imported as `@bloom-builder/shared/thai-address` (a separate entry point), so the dataset is only
// bundled into the pages that need it.
import type { DeliveryProvince, Locale } from '../constants';
import { isDeliveryProvince } from '../constants';
import data from './data.json';

export interface LocalizedName {
  th: string;
  en: string;
}
export interface Subdistrict {
  name: LocalizedName;
  postcode: string;
}
export interface District {
  name: LocalizedName;
  subdistricts: Subdistrict[];
}
export interface ProvinceAreas {
  code: DeliveryProvince;
  name: LocalizedName;
  districts: District[];
}

export const THAI_ADDRESS_SOURCE = { url: data.source, version: data.version } as const;

const provinces = data.provinces as ProvinceAreas[];

export function getProvinceAreas(code: string): ProvinceAreas | undefined {
  return provinces.find((p) => p.code === code);
}

export function getDistricts(province: string): District[] {
  return getProvinceAreas(province)?.districts ?? [];
}

export function findDistrict(province: string, districtTh: string): District | undefined {
  return getDistricts(province).find((d) => d.name.th === districtTh);
}

export function getSubdistricts(province: string, districtTh: string): Subdistrict[] {
  return findDistrict(province, districtTh)?.subdistricts ?? [];
}

export function findSubdistrict(
  province: string,
  districtTh: string,
  subdistrictTh: string,
): Subdistrict | undefined {
  return getSubdistricts(province, districtTh).find((s) => s.name.th === subdistrictTh);
}

/** Display name in the UI language; unknown (e.g. legacy) values are shown as stored. */
export function displayName(name: LocalizedName | undefined, fallback: string, locale: Locale) {
  return name ? name[locale] : fallback;
}

/** One-line address in the UI language, e.g. "99/1 ซอยสุขุมวิท 21 แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพมหานคร 10110". */
export function formatAddressLine(
  address: {
    line1: string;
    subdistrict: string;
    district: string;
    province: DeliveryProvince;
    postcode: string;
  },
  locale: Locale,
): string {
  const province = getProvinceAreas(address.province);
  const district = findDistrict(address.province, address.district);
  const subdistrict = findSubdistrict(address.province, address.district, address.subdistrict);
  const parts = [
    address.line1,
    displayName(subdistrict?.name, address.subdistrict, locale),
    displayName(district?.name, address.district, locale),
    `${displayName(province?.name, address.province, locale)} ${address.postcode}`,
  ];
  return parts.join(locale === 'th' ? ' ' : ', ');
}

export interface ServiceAreaInput {
  province: string;
  /** Thai name with its prefix, e.g. `เขตวัฒนา` / `อำเภอคลองหลวง`. */
  district: string;
  /** Thai name with its prefix, e.g. `แขวงคลองเตยเหนือ` / `ตำบลคลองหนึ่ง`. */
  subdistrict: string;
}

export type ServiceAreaResult =
  { ok: true } | { ok: false; field: 'province' | 'district' | 'subdistrict' };

/**
 * True when the province is a delivery province and the district and subdistrict really belong
 * to it (CLAUDE.md rule 9). `field` names the first part that does not match.
 */
export function checkServiceArea({
  province,
  district,
  subdistrict,
}: ServiceAreaInput): ServiceAreaResult {
  if (!isDeliveryProvince(province)) return { ok: false, field: 'province' };
  if (!findDistrict(province, district)) return { ok: false, field: 'district' };
  if (!findSubdistrict(province, district, subdistrict)) return { ok: false, field: 'subdistrict' };
  return { ok: true };
}
