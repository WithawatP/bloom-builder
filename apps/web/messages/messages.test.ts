import { ERROR_CODES } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import th from './th.json';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null
      ? keys(value as object, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

describe('messages', () => {
  it('th.json and en.json define the same keys', () => {
    expect(keys(th).sort()).toEqual(keys(en).sort());
  });

  it('has no empty translations', () => {
    for (const [name, messages] of Object.entries({ th, en })) {
      const empty = keys(messages).filter((path) => {
        const value = path
          .split('.')
          .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages);
        return typeof value !== 'string' || value.trim() === '';
      });
      expect(empty, `${name}.json`).toEqual([]);
    }
  });

  it('translates every api error code', () => {
    for (const [name, messages] of Object.entries({ th, en })) {
      const missing = ERROR_CODES.filter((code) => !(code in messages.Errors));
      expect(missing, `${name}.json Errors`).toEqual([]);
    }
  });
});
