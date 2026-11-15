import { describe, expect, it } from 'vitest';
import { postAuthLocale, safeNextPath } from './next-path';

describe('safeNextPath', () => {
  it('keeps same-site paths with query and hash', () => {
    expect(safeNextPath('/account/addresses')).toBe('/account/addresses');
    expect(safeNextPath('/builder?preset=abc#top')).toBe('/builder?preset=abc#top');
  });

  it('strips a locale prefix (the router adds the current one)', () => {
    expect(safeNextPath('/en/orders')).toBe('/orders');
    expect(safeNextPath('/th')).toBe('/');
  });

  it('rejects external and protocol-relative targets', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'orders', '']) {
      expect(safeNextPath(bad), bad).toBeNull();
    }
    expect(safeNextPath(null)).toBeNull();
  });

  it('never redirects back to the auth pages', () => {
    expect(safeNextPath('/login')).toBeNull();
    expect(safeNextPath('/th/register?next=/x')).toBeNull();
  });
});

describe('postAuthLocale', () => {
  it('switches to the profile language when it differs', () => {
    expect(postAuthLocale('en', 'th')).toBe('en');
    expect(postAuthLocale('th', 'en')).toBe('th');
  });

  it('keeps the current language when it already matches or is unknown', () => {
    expect(postAuthLocale('th', 'th')).toBeUndefined();
    expect(postAuthLocale(null, 'en')).toBeUndefined();
    expect(postAuthLocale(undefined, 'th')).toBeUndefined();
  });
});
