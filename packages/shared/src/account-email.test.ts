import { describe, expect, it } from 'vitest';
import { resendVerificationRequestSchema } from './account-email';
import { loginRequestSchema, nextPathSchema, pendingBouquetSchema } from './user';

describe('nextPathSchema', () => {
  it('accepts same-site paths only', () => {
    for (const ok of ['/', '/builder?resume=order', '/invite?token=abc_DEF-1', '/account/orders']) {
      expect(nextPathSchema.safeParse(ok).success).toBe(true);
    }
    for (const bad of [
      'builder',
      '//evil.example',
      '/\\evil',
      'https://evil.example/',
      '/a b',
      '',
    ]) {
      expect(nextPathSchema.safeParse(bad).success).toBe(false);
    }
    expect(nextPathSchema.safeParse(`/${'a'.repeat(512)}`).success).toBe(false);
  });
});

describe('pendingBouquetSchema', () => {
  const id = 'a'.repeat(24);
  it('takes 0–6 stems in slots, paper and ribbon may be null', () => {
    expect(pendingBouquetSchema.parse({ stems: [], paperId: null, ribbonId: null })).toEqual({
      stems: [],
      paperId: null,
      ribbonId: null,
    });
    expect(
      pendingBouquetSchema.safeParse({
        stems: Array.from({ length: 7 }, () => ({ flowerId: id, slot: 0 })),
        paperId: id,
        ribbonId: id,
      }).success,
    ).toBe(false);
    expect(
      pendingBouquetSchema.safeParse({
        stems: [{ flowerId: id, slot: 6 }],
        paperId: null,
        ribbonId: null,
      }).success,
    ).toBe(false);
  });

  it('rides along with resend, and login takes an optional invite token', () => {
    expect(
      resendVerificationRequestSchema.parse({
        email: ' A@Example.com ',
        next: '/builder?resume=order',
        bouquet: { stems: [{ flowerId: id, slot: 2 }], paperId: id, ribbonId: null },
      }).email,
    ).toBe('a@example.com');
    expect(
      loginRequestSchema.safeParse({ email: 'a@b.co', password: 'x', inviteToken: 't' }).success,
    ).toBe(true);
  });
});
