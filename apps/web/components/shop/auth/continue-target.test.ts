import { describe, expect, it } from 'vitest';
import { continueKind } from './continue-target';

describe('continueKind', () => {
  it('names where a confirmed sign-up carries on', () => {
    expect(continueKind(null)).toBe('home');
    expect(continueKind('/')).toBe('home');
    expect(continueKind('/builder?resume=order')).toBe('order');
    expect(continueKind('/builder?resume=save')).toBe('save');
    expect(continueKind('/builder?resume=presets')).toBe('presets');
    expect(continueKind('/builder')).toBe('builder');
    expect(continueKind('/account/orders')).toBe('other');
  });
});
