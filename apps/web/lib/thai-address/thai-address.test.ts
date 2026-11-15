import { DELIVERY_PROVINCES } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import {
  findSubdistrict,
  formatAddressLine,
  getDistricts,
  getProvinceAreas,
  getSubdistricts,
} from './index';

describe('thai-address dataset', () => {
  it('contains exactly the delivery provinces', () => {
    for (const code of DELIVERY_PROVINCES) expect(getProvinceAreas(code)).toBeDefined();
    expect(getProvinceAreas('chiang_mai')).toBeUndefined();
  });

  it('has every Bangkok khet and Pathum Thani amphoe with 5-digit postcodes', () => {
    expect(getDistricts('bangkok')).toHaveLength(50);
    expect(getDistricts('pathum_thani')).toHaveLength(7);
    for (const code of DELIVERY_PROVINCES) {
      for (const district of getDistricts(code)) {
        expect(district.subdistricts.length, district.name.th).toBeGreaterThan(0);
        for (const sub of district.subdistricts) expect(sub.postcode).toMatch(/^\d{5}$/);
      }
    }
  });

  it('looks up the postcode from province → district → subdistrict', () => {
    expect(findSubdistrict('bangkok', 'เขตวัฒนา', 'แขวงคลองเตยเหนือ')?.postcode).toBe('10110');
    expect(getSubdistricts('pathum_thani', 'อำเภอคลองหลวง').map((s) => s.name.th)).toContain(
      'ตำบลคลองหนึ่ง',
    );
  });

  it('formats a stored (Thai) address in either language', () => {
    const address = {
      line1: '99/1 ซอยสุขุมวิท 21',
      subdistrict: 'แขวงคลองเตยเหนือ',
      district: 'เขตวัฒนา',
      province: 'bangkok' as const,
      postcode: '10110',
    };
    expect(formatAddressLine(address, 'th')).toBe(
      '99/1 ซอยสุขุมวิท 21 แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพมหานคร 10110',
    );
    expect(formatAddressLine(address, 'en')).toBe(
      '99/1 ซอยสุขุมวิท 21, Khlong Toei Nuea, Watthana, Bangkok 10110',
    );
  });
});
