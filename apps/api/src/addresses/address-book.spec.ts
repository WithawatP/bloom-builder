import { ErrorCode, MAX_ADDRESSES_PER_USER } from '@bloom-builder/shared';
import { Types } from 'mongoose';
import { ApiException } from '../common/api-exception';
import { SEED_CUSTOMER_ADDRESS } from '../seed/seed-data';
import type { AddressEntry } from '../users/user.schema';
import {
  addAddress,
  assertInServiceArea,
  normalizeDefault,
  removeAddress,
  setDefaultAddress,
  updateAddress,
} from './address-book';

const input = {
  label: 'Home',
  recipientName: 'Somchai',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok' as const,
  postcode: '10110',
};

function defaults(list: AddressEntry[]): string[] {
  return list.filter((a) => a.isDefault).map((a) => a.label);
}

function build(labels: string[]): AddressEntry[] {
  return labels.reduce<AddressEntry[]>((list, label) => addAddress(list, { ...input, label }), []);
}

function errorBody(fn: () => unknown): unknown {
  try {
    fn();
  } catch (err) {
    return err instanceof ApiException ? err.getResponse() : err;
  }
  return undefined;
}

function errorCode(fn: () => unknown): unknown {
  const body = errorBody(fn);
  return (body as { code?: unknown } | undefined)?.code ?? body;
}

describe('address book invariants', () => {
  it('makes the first address the default even when isDefault is false', () => {
    const list = addAddress([], { ...input, isDefault: false });
    expect(defaults(list)).toEqual(['Home']);
  });

  it('keeps the existing default when adding more, unless isDefault is true', () => {
    let list = build(['A', 'B']);
    expect(defaults(list)).toEqual(['A']);
    list = addAddress(list, { ...input, label: 'C', isDefault: true });
    expect(defaults(list)).toEqual(['C']);
  });

  it('moves the default to the oldest remaining address when the default is deleted', () => {
    let list = build(['A', 'B', 'C']);
    list = setDefaultAddress(list, (list[1] as AddressEntry)._id.toHexString()); // B
    list = removeAddress(list, (list[1] as AddressEntry)._id.toHexString());
    expect(list.map((a) => a.label)).toEqual(['A', 'C']);
    expect(defaults(list)).toEqual(['A']);
  });

  it('leaves the default alone when another address is deleted', () => {
    let list = build(['A', 'B']);
    list = removeAddress(list, (list[1] as AddressEntry)._id.toHexString());
    expect(defaults(list)).toEqual(['A']);
  });

  it('deleting the last address leaves an empty list', () => {
    const list = build(['A']);
    expect(removeAddress(list, (list[0] as AddressEntry)._id.toHexString())).toEqual([]);
  });

  it('setDefault switches exactly one address', () => {
    let list = build(['A', 'B', 'C']);
    list = setDefaultAddress(list, (list[2] as AddressEntry)._id.toHexString());
    expect(defaults(list)).toEqual(['C']);
  });

  it('update changes fields but never the default flag', () => {
    const list = build(['A', 'B']);
    const updated = updateAddress(list, (list[1] as AddressEntry)._id.toHexString(), {
      label: 'Office',
      note: 'Leave at the front desk',
    });
    expect(updated.map((a) => a.label)).toEqual(['A', 'Office']);
    expect(updated[1]?.note).toBe('Leave at the front desk');
    expect(defaults(updated)).toEqual(['A']);
    // An empty note clears it.
    expect(
      updateAddress(updated, (updated[1] as AddressEntry)._id.toHexString(), { note: '' })[1]?.note,
    ).toBeNull();
  });

  it('throws NOT_FOUND for unknown ids', () => {
    const list = build(['A']);
    const missing = new Types.ObjectId().toHexString();
    expect(errorCode(() => removeAddress(list, missing))).toBe(ErrorCode.NOT_FOUND);
    expect(errorCode(() => setDefaultAddress(list, missing))).toBe(ErrorCode.NOT_FOUND);
    expect(errorCode(() => updateAddress(list, missing, { label: 'x' }))).toBe(ErrorCode.NOT_FOUND);
  });

  it(`refuses more than ${MAX_ADDRESSES_PER_USER} addresses`, () => {
    const list = build(Array.from({ length: MAX_ADDRESSES_PER_USER }, (_, i) => `A${i}`));
    expect(errorCode(() => addAddress(list, input))).toBe(ErrorCode.ADDRESS_LIMIT_REACHED);
  });

  it('normalizeDefault repairs zero or several defaults', () => {
    const list = build(['A', 'B', 'C']).map((a) => ({ ...a, isDefault: true }));
    expect(defaults(normalizeDefault(list))).toEqual(['A']);
    const none = list.map((a) => ({ ...a, isDefault: false }));
    expect(defaults(normalizeDefault(none))).toEqual(['A']);
  });
});

describe('address service area', () => {
  const outOfArea = (field: string) => ({
    code: ErrorCode.ADDRESS_OUT_OF_AREA,
    message: expect.any(String),
    details: [{ path: field, message: expect.any(String), code: ErrorCode.ADDRESS_OUT_OF_AREA }],
  });

  it('accepts a Bangkok and a Pathum Thani address', () => {
    expect(() => addAddress([], input)).not.toThrow();
    expect(() =>
      addAddress([], {
        ...input,
        province: 'pathum_thani',
        district: 'อำเภอคลองหลวง',
        subdistrict: 'ตำบลคลองหนึ่ง',
        postcode: '12120',
      }),
    ).not.toThrow();
  });

  it('rejects a district that is not in the province', () => {
    expect(errorBody(() => addAddress([], { ...input, province: 'pathum_thani' }))).toEqual(
      outOfArea('district'),
    );
  });

  it('rejects a subdistrict that is not in the district', () => {
    expect(errorBody(() => addAddress([], { ...input, subdistrict: 'แขวงคลองตัน' }))).toEqual(
      outOfArea('subdistrict'),
    );
  });

  it('re-checks the merged address when an update changes the area', () => {
    const list = build(['A']);
    const id = (list[0] as AddressEntry)._id.toHexString();
    expect(errorBody(() => updateAddress(list, id, { province: 'pathum_thani' }))).toEqual(
      outOfArea('district'),
    );
    expect(errorBody(() => updateAddress(list, id, { subdistrict: 'แขวงคลองตัน' }))).toEqual(
      outOfArea('subdistrict'),
    );
    const moved = updateAddress(list, id, {
      province: 'pathum_thani',
      district: 'อำเภอคลองหลวง',
      subdistrict: 'ตำบลคลองหนึ่ง',
    });
    expect(moved[0]?.district).toBe('อำเภอคลองหลวง');
  });

  it('accepts the seeded demo address', () => {
    expect(() => assertInServiceArea(SEED_CUSTOMER_ADDRESS)).not.toThrow();
  });

  it('lets an older out-of-area address change only its label', () => {
    const legacy: AddressEntry = {
      ...(build(['Old'])[0] as AddressEntry),
      district: 'Watthana',
      subdistrict: 'Khlong Toei Nuea',
    };
    const updated = updateAddress([legacy], legacy._id.toHexString(), { label: 'Home' });
    expect(updated[0]?.label).toBe('Home');
  });
});
