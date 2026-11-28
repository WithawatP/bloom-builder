import { BRAND_NAME } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import th from '@/messages/th.json';
import { BRAND_PLACEHOLDER, withBrand } from './messages';

const FORMER_NAMES = /bloom ?builder/i;

describe('shop name (M5.4)', () => {
  it.each([
    ['th', th],
    ['en', en],
  ])('%s: the header, tab title and admin show BRAND_NAME', (_name, raw) => {
    const messages = withBrand(raw);
    expect(messages.Brand.name).toBe(BRAND_NAME);
    expect(messages.Metadata.title).toBe(BRAND_NAME);
    expect(messages.Metadata.titleTemplate).toBe(`{page} · ${BRAND_NAME}`);
    expect(messages.Admin.shell.subtitle).toBe(BRAND_NAME);
    expect(messages.Auth.spamBody).toContain(BRAND_NAME);
    expect(JSON.stringify(messages)).not.toContain(BRAND_PLACEHOLDER);
  });

  it.each([
    ['th', th],
    ['en', en],
  ])('%s.json names the shop only through {brand}', (_name, raw) => {
    const text = JSON.stringify(raw);
    expect(text).not.toContain(BRAND_NAME);
    expect(text).not.toMatch(FORMER_NAMES);
    expect(text).toContain(BRAND_PLACEHOLDER);
  });

  it('keeps other ICU arguments', () => {
    expect(withBrand({ a: { b: '{count} · {brand}' } })).toEqual({
      a: { b: `{count} · ${BRAND_NAME}` },
    });
  });
});
