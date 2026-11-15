import { DELIVERY_PROVINCES } from '../constants';
import { describe, expect, it } from 'vitest';
import {
  checkServiceArea,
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

  describe('checkServiceArea', () => {
    const watthana = { district: 'เขตวัฒนา', subdistrict: 'แขวงคลองเตยเหนือ' };

    it('accepts a district and subdistrict of the province', () => {
      expect(checkServiceArea({ province: 'bangkok', ...watthana })).toEqual({ ok: true });
      expect(
        checkServiceArea({
          province: 'pathum_thani',
          district: 'อำเภอคลองหลวง',
          subdistrict: 'ตำบลคลองหนึ่ง',
        }),
      ).toEqual({ ok: true });
    });

    it('rejects a province outside the delivery area', () => {
      expect(checkServiceArea({ province: 'chiang_mai', ...watthana })).toEqual({
        ok: false,
        field: 'province',
      });
    });

    it('rejects a district of another province', () => {
      expect(checkServiceArea({ province: 'pathum_thani', ...watthana })).toEqual({
        ok: false,
        field: 'district',
      });
    });

    it('rejects a subdistrict of another district', () => {
      expect(
        checkServiceArea({
          province: 'bangkok',
          district: 'เขตวัฒนา',
          subdistrict: 'แขวงคลองตัน',
        }),
      ).toEqual({ ok: false, field: 'subdistrict' });
    });

    it('rejects names without their Thai prefix or in English', () => {
      expect(
        checkServiceArea({ province: 'bangkok', district: 'วัฒนา', subdistrict: 'คลองเตยเหนือ' }),
      ).toEqual({ ok: false, field: 'district' });
      expect(
        checkServiceArea({
          province: 'bangkok',
          district: 'Watthana',
          subdistrict: 'Khlong Toei Nuea',
        }),
      ).toEqual({ ok: false, field: 'district' });
    });
  });
});
