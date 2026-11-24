import { createHash, randomBytes } from 'node:crypto';

/** SHA-256 hex of an email-link token — the only form stored (M5.2). */
export function hashLinkToken(token: string): string {
  return createHash('sha256').update(token.trim()).digest('hex');
}

/** A fresh link token (32 random bytes, base64url) and its stored hash. */
export function newLinkToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashLinkToken(token) };
}
