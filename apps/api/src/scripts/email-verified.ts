// M5.2 migration: accounts from before email confirmation existed count as confirmed, so nobody
// already using the shop is locked out. Admins get `adminSince` = their sign-up date. Accounts
// signed up through the M5.2 flow (they have `unverifiedExpiresAt`) are left alone. Idempotent.
import type { Connection } from 'mongoose';

export interface EmailVerifiedSummary {
  database: string;
  verified: number;
  admins: number;
}

export async function migrateEmailVerified(connection: Connection): Promise<EmailVerifiedSummary> {
  const users = connection.collection('users');
  const verified = await users.updateMany(
    { emailVerifiedAt: { $exists: false }, unverifiedExpiresAt: { $exists: false } },
    [{ $set: { emailVerifiedAt: '$createdAt' } }],
  );
  // Some very old documents may lack createdAt.
  await users.updateMany(
    { emailVerifiedAt: null, unverifiedExpiresAt: { $exists: false } },
    { $set: { emailVerifiedAt: new Date() } },
  );
  const admins = await users.updateMany(
    { role: 'admin', $or: [{ adminSince: { $exists: false } }, { adminSince: null }] },
    [{ $set: { adminSince: { $ifNull: ['$createdAt', '$$NOW'] } } }],
  );
  return {
    database: connection.name,
    verified: verified.modifiedCount,
    admins: admins.modifiedCount,
  };
}
