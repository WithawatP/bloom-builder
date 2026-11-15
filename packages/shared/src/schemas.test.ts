import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createAddressRequestSchema, updateAddressRequestSchema } from './address';
import { createDeliveryZoneRequestSchema } from './delivery-zone';
import { ErrorCode } from './errors';
import { createFlowerRequestSchema } from './flower';
import { createOptionRequestSchema } from './option';
import { createStockLotRequestSchema, updateStockLotRequestSchema } from './stock-lot';
import { changePasswordRequestSchema, registerRequestSchema, updateMeRequestSchema } from './user';

const address = {
  label: 'Home',
  recipientName: 'Somchai',
  recipientPhone: '0812345678',
  line1: '99/1 Sukhumvit 21',
  subdistrict: 'Khlong Toei Nuea',
  district: 'Watthana',
  province: 'bangkok',
  postcode: '10110',
};

describe('registerRequestSchema', () => {
  it('normalises the email and accepts optional fields', () => {
    const parsed = registerRequestSchema.parse({
      email: '  Jane@Example.COM ',
      password: 'correct horse',
      name: ' Jane ',
    });
    expect(parsed).toEqual({ email: 'jane@example.com', password: 'correct horse', name: 'Jane' });
  });

  it('rejects short passwords, bad emails and unknown fields', () => {
    expect(
      registerRequestSchema.safeParse({ email: 'x@y.co', password: 'short', name: 'a' }).success,
    ).toBe(false);
    expect(
      registerRequestSchema.safeParse({ email: 'nope', password: 'longenough', name: 'a' }).success,
    ).toBe(false);
    expect(
      registerRequestSchema.safeParse({
        email: 'x@y.co',
        password: 'longenough',
        name: 'a',
        role: 'admin',
      }).success,
    ).toBe(false);
  });
});

describe('user updates', () => {
  it('lets PATCH /me clear the phone with null but not change the email', () => {
    expect(updateMeRequestSchema.parse({ phone: null })).toEqual({ phone: null });
    expect(updateMeRequestSchema.safeParse({ email: 'a@b.co' }).success).toBe(false);
  });

  it('requires a different new password', () => {
    expect(
      changePasswordRequestSchema.safeParse({
        currentPassword: 'samesame1',
        newPassword: 'samesame1',
      }).success,
    ).toBe(false);
  });
});

describe('address schemas', () => {
  it('accepts both served provinces', () => {
    expect(createAddressRequestSchema.parse(address).province).toBe('bangkok');
    expect(
      createAddressRequestSchema.parse({ ...address, province: 'pathum_thani' }).province,
    ).toBe('pathum_thani');
  });

  it('flags other provinces with ADDRESS_PROVINCE_NOT_SERVED', () => {
    const result = createAddressRequestSchema.safeParse({ ...address, province: 'chiang_mai' });
    expect(result.success).toBe(false);
    const issue = result.error?.issues.find((i) => i.path.join('.') === 'province');
    expect(issue).toMatchObject({
      code: 'custom',
      params: { code: ErrorCode.ADDRESS_PROVINCE_NOT_SERVED },
    });
  });

  it('flags the province on PATCH too, and forbids isDefault there', () => {
    expect(updateAddressRequestSchema.safeParse({ province: 'phuket' }).success).toBe(false);
    expect(updateAddressRequestSchema.safeParse({ isDefault: true }).success).toBe(false);
    expect(updateAddressRequestSchema.parse({ label: 'Office' })).toEqual({ label: 'Office' });
  });

  it('validates phone and postcode formats', () => {
    expect(
      createAddressRequestSchema.safeParse({ ...address, recipientPhone: '+66812345678' }).success,
    ).toBe(false);
    expect(createAddressRequestSchema.safeParse({ ...address, postcode: '1011' }).success).toBe(
      false,
    );
  });
});

describe('catalog admin schemas', () => {
  const flower = {
    slug: 'rose-red',
    name: { th: 'กุหลาบแดง', en: 'Red rose' },
    pricePerStemSatang: 6_000,
    colorHex: '#C8102E',
    modelKey: 'rose_red',
  };

  it('normalises colorHex and rejects float prices', () => {
    expect(createFlowerRequestSchema.parse(flower).colorHex).toBe('#c8102e');
    expect(
      createFlowerRequestSchema.safeParse({ ...flower, pricePerStemSatang: 60.5 }).success,
    ).toBe(false);
    expect(createFlowerRequestSchema.safeParse({ ...flower, slug: 'Rose Red' }).success).toBe(
      false,
    );
  });

  it('validates option type and delivery zone province', () => {
    const option = {
      type: 'paper',
      name: { th: 'ครีม', en: 'Cream' },
      colorHex: '#f9f6f0',
      priceSatang: 3_000,
    };
    expect(createOptionRequestSchema.safeParse(option).success).toBe(true);
    expect(createOptionRequestSchema.safeParse({ ...option, type: 'vase' }).success).toBe(false);
    expect(
      createDeliveryZoneRequestSchema.safeParse({ province: 'nonthaburi', feeSatang: 5_000 })
        .success,
    ).toBe(false);
  });

  it('requires expiresAt on or after the receiving day (Asia/Bangkok)', () => {
    const lot = {
      quantityReceived: 20,
      receivedAt: '2026-11-15T08:00:00+07:00',
      expiresAt: '2026-11-15',
    };
    expect(createStockLotRequestSchema.safeParse(lot).success).toBe(true);
    expect(createStockLotRequestSchema.safeParse({ ...lot, expiresAt: '2026-11-14' }).success).toBe(
      false,
    );
    expect(createStockLotRequestSchema.safeParse({ ...lot, expiresAt: '2026-02-30' }).success).toBe(
      false,
    );
    expect(createStockLotRequestSchema.safeParse({ ...lot, quantityReceived: 0 }).success).toBe(
      false,
    );
    expect(updateStockLotRequestSchema.safeParse({ note: null }).success).toBe(true);
  });
});

describe('OpenAPI generation', () => {
  it('can render every request schema as JSON Schema', () => {
    for (const schema of [
      registerRequestSchema,
      createAddressRequestSchema,
      updateAddressRequestSchema,
      createFlowerRequestSchema,
      createStockLotRequestSchema,
      createOptionRequestSchema,
      createDeliveryZoneRequestSchema,
    ]) {
      expect(() => z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'input' })).not.toThrow();
    }
  });
});
