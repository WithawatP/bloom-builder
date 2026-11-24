import { hashLinkToken, newLinkToken } from './link-token';

describe('email link tokens', () => {
  it('are random, url-safe, and only their SHA-256 is kept', () => {
    const a = newLinkToken();
    const b = newLinkToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(a.hash).not.toContain(a.token);
    expect(hashLinkToken(a.token)).toBe(a.hash);
    // A pasted link with stray whitespace still matches.
    expect(hashLinkToken(` ${a.token}\n`)).toBe(a.hash);
    expect(hashLinkToken(b.token)).not.toBe(a.hash);
  });
});
