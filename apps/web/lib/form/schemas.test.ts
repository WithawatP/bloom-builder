import { PASSWORD_MIN_LENGTH } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { type FieldMessage, issueToFieldMessage } from './field-messages';
import {
  addressFormSchema,
  type AddressFormValues,
  changePasswordFormSchema,
  profileFormSchema,
  registerFormSchema,
  type RegisterFormValues,
  toRegisterRequest,
} from './schemas';

/** Field → translated-message descriptor, the way forms see it. */
function fieldMessages(schema: z.ZodType, values: unknown): Record<string, FieldMessage> {
  const result = schema.safeParse(values, { reportInput: true });
  if (result.success) return {};
  const out: Record<string, FieldMessage> = {};
  for (const issue of result.error.issues) {
    const path = issue.path.join('.');
    out[path] ??= issueToFieldMessage(issue);
  }
  return out;
}

const validRegister: RegisterFormValues = {
  name: 'สมหญิง ใจดี',
  email: '  Somying@Example.com ',
  phone: '',
  password: 'flowers-123',
  confirmPassword: 'flowers-123',
};

describe('registerFormSchema', () => {
  it('accepts a valid form and builds the api request', () => {
    const parsed = registerFormSchema.parse(validRegister);
    expect(toRegisterRequest(parsed, 'th')).toEqual({
      name: 'สมหญิง ใจดี',
      email: 'somying@example.com',
      phone: undefined,
      password: 'flowers-123',
      locale: 'th',
    });
  });

  it('treats an empty phone as not provided but validates a filled one', () => {
    expect(registerFormSchema.parse({ ...validRegister, phone: '  ' }).phone).toBeUndefined();
    expect(registerFormSchema.parse({ ...validRegister, phone: '0812345678' }).phone).toBe(
      '0812345678',
    );
    expect(fieldMessages(registerFormSchema, { ...validRegister, phone: '081-234' })).toEqual({
      phone: { ns: 'Validation', key: 'phone' },
    });
  });

  it('maps empty fields to "required"', () => {
    const messages = fieldMessages(registerFormSchema, {
      name: ' ',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    });
    expect(messages.name).toEqual({ ns: 'Validation', key: 'required' });
    expect(messages.email).toEqual({ ns: 'Validation', key: 'required' });
    expect(messages.password).toEqual({ ns: 'Validation', key: 'required' });
  });

  it('reports a bad email, a short password and a mismatched confirmation together', () => {
    expect(
      fieldMessages(registerFormSchema, {
        ...validRegister,
        email: 'not-an-email',
        password: 'short',
        confirmPassword: 'different',
      }),
    ).toEqual({
      email: { ns: 'Validation', key: 'email' },
      password: { ns: 'Validation', key: 'tooShort', values: { min: PASSWORD_MIN_LENGTH } },
      confirmPassword: { ns: 'Validation', key: 'passwordMismatch' },
    });
  });
});

const validAddress: AddressFormValues = {
  label: 'บ้าน',
  recipientName: 'สมชาย ใจดี',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  province: 'bangkok',
  district: 'เขตวัฒนา',
  subdistrict: 'แขวงคลองเตยเหนือ',
  postcode: '10110',
  note: '',
  isDefault: false,
};

describe('addressFormSchema', () => {
  it('accepts a Bangkok address and drops an empty note', () => {
    const parsed = addressFormSchema.parse(validAddress);
    expect(parsed.note).toBeUndefined();
    expect(parsed.province).toBe('bangkok');
  });

  it('accepts Pathum Thani', () => {
    expect(
      addressFormSchema.safeParse({
        ...validAddress,
        province: 'pathum_thani',
        district: 'อำเภอคลองหลวง',
        subdistrict: 'ตำบลคลองหนึ่ง',
        postcode: '12120',
      }).success,
    ).toBe(true);
  });

  it('rejects provinces outside the delivery area with the domain code', () => {
    expect(fieldMessages(addressFormSchema, { ...validAddress, province: 'chiang_mai' })).toEqual({
      province: { ns: 'Errors', key: 'ADDRESS_PROVINCE_NOT_SERVED' },
    });
  });

  it('asks for a province when none is chosen', () => {
    expect(fieldMessages(addressFormSchema, { ...validAddress, province: '' })).toEqual({
      province: { ns: 'Validation', key: 'required' },
    });
  });

  it('validates phone, postcode and required fields', () => {
    expect(
      fieldMessages(addressFormSchema, {
        ...validAddress,
        recipientPhone: '12345',
        postcode: '101',
        line1: '',
        district: '',
      }),
    ).toEqual({
      recipientPhone: { ns: 'Validation', key: 'phone' },
      postcode: { ns: 'Validation', key: 'postcode' },
      line1: { ns: 'Validation', key: 'required' },
      district: { ns: 'Validation', key: 'required' },
    });
  });

  it('limits the note length', () => {
    expect(fieldMessages(addressFormSchema, { ...validAddress, note: 'ก'.repeat(301) })).toEqual({
      note: { ns: 'Validation', key: 'tooLong', values: { max: 300 } },
    });
  });
});

describe('profile and password forms', () => {
  it('turns an empty phone into null so the api clears it', () => {
    expect(profileFormSchema.parse({ name: 'A', phone: '', locale: 'en' }).phone).toBeNull();
  });

  it('requires the new password to differ and to match its confirmation', () => {
    expect(
      fieldMessages(changePasswordFormSchema, {
        currentPassword: 'flowers-123',
        newPassword: 'flowers-123',
        confirmNewPassword: 'flowers-123',
      }),
    ).toEqual({ newPassword: { ns: 'Validation', key: 'passwordSameAsCurrent' } });

    expect(
      fieldMessages(changePasswordFormSchema, {
        currentPassword: 'flowers-123',
        newPassword: 'roses-4567',
        confirmNewPassword: 'roses-4568',
      }),
    ).toEqual({ confirmNewPassword: { ns: 'Validation', key: 'passwordMismatch' } });
  });
});
