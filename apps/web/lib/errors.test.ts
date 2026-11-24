import { ERROR_CODES, ErrorCode, MAX_ADDRESSES_PER_USER } from '@bloom-builder/shared';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import th from '@/messages/th.json';
import { ApiRequestError, NETWORK_ERROR, UNKNOWN_ERROR } from './api';
import { messageForCode, messageForError } from './errors';

const translators = {
  th: createTranslator({ locale: 'th', messages: th, namespace: 'Errors' }),
  en: createTranslator({ locale: 'en', messages: en, namespace: 'Errors' }),
};

describe('error code → message', () => {
  it('keeps known api codes', () => {
    expect(messageForCode(ErrorCode.EMAIL_TAKEN)).toEqual({ code: 'EMAIL_TAKEN' });
    expect(messageForError(new ApiRequestError('AUTH_INVALID_CREDENTIALS', 'x', 401))).toEqual({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  });

  it('keeps the web-only network code', () => {
    expect(messageForError(new ApiRequestError(NETWORK_ERROR, 'Failed to fetch', null))).toEqual({
      code: NETWORK_ERROR,
    });
  });

  it('falls back to UNKNOWN for unknown codes and non-api errors', () => {
    expect(messageForCode('SOMETHING_NEW')).toEqual({ code: UNKNOWN_ERROR });
    expect(messageForError(new TypeError('boom'))).toEqual({ code: UNKNOWN_ERROR });
    expect(messageForError('nope')).toEqual({ code: UNKNOWN_ERROR });
  });

  it('fills ICU values from shared constants', () => {
    expect(messageForCode(ErrorCode.ADDRESS_LIMIT_REACHED)).toEqual({
      code: 'ADDRESS_LIMIT_REACHED',
      values: { max: MAX_ADDRESSES_PER_USER },
    });
    expect(translators.th('ADDRESS_LIMIT_REACHED', { max: MAX_ADDRESSES_PER_USER })).toContain(
      String(MAX_ADDRESSES_PER_USER),
    );
  });

  it.each(['th', 'en'] as const)('renders every code in %s without missing arguments', (locale) => {
    const t = translators[locale];
    for (const code of [...ERROR_CODES, NETWORK_ERROR, UNKNOWN_ERROR]) {
      const { code: key, values } = messageForCode(code);
      const text = t(key, values);
      expect(text, code).not.toMatch(/[{}]/);
      expect(text, code).not.toBe(`Errors.${code}`);
    }
  });

  it('names the closed province from the error details (M5.1)', () => {
    const closed = (province: unknown) =>
      messageForError(
        new ApiRequestError(ErrorCode.DELIVERY_ZONE_CLOSED, 'closed', 409, { province }),
      );
    const pathum = closed('pathum_thani');
    expect(pathum).toEqual({ code: 'DELIVERY_ZONE_CLOSED', values: { province: 'pathum_thani' } });
    expect(translators.th(pathum.code, pathum.values)).toBe('ขณะนี้งดจัดส่งในปทุมธานี');
    expect(translators.en(pathum.code, pathum.values)).toBe(
      'Delivery to Pathum Thani is paused for now',
    );
    // Unknown province: a generic sentence, never a raw key.
    const other = closed('chiang_mai');
    expect(translators.th(other.code, other.values)).toBe('ขณะนี้งดจัดส่งในจังหวัดนี้');
  });

  it('shows Thai and English text for the same code', () => {
    expect(translators.th('AUTH_REFRESH_INVALID')).toBe(th.Errors.AUTH_REFRESH_INVALID);
    expect(translators.en('AUTH_REFRESH_INVALID')).toBe(en.Errors.AUTH_REFRESH_INVALID);
  });
});
