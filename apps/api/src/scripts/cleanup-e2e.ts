import type { Connection } from 'mongoose';

/**
 * Accounts the Playwright presets specs created in the dev database before e2e got its own test
 * database: `presets-e2e-…@example.com` and `presets-screens-…@example.com`. Nothing else matches.
 */
export const E2E_ACCOUNT_EMAIL = /^presets-(e2e|screens)-[^@\s]*@example\.com$/;

export interface CleanupSummary {
  users: number;
  presets: number;
  sessions: number;
  orders: number;
}

/** Deletes those accounts with their presets, refresh sessions and orders. Safe to re-run. */
export async function cleanupE2eAccounts(connection: Connection): Promise<CleanupSummary> {
  const users = await connection
    .collection('users')
    .find({ email: E2E_ACCOUNT_EMAIL }, { projection: { _id: 1 } })
    .toArray();
  const ids = users.map((u) => u._id);
  if (ids.length === 0) return { users: 0, presets: 0, sessions: 0, orders: 0 };
  const byUser = { userId: { $in: ids } };
  const [presets, sessions, orders] = await Promise.all([
    connection.collection('presets').deleteMany(byUser),
    connection.collection('refreshSessions').deleteMany(byUser),
    connection.collection('orders').deleteMany(byUser),
  ]);
  const removed = await connection.collection('users').deleteMany({ _id: { $in: ids } });
  return {
    users: removed.deletedCount,
    presets: presets.deletedCount,
    sessions: sessions.deletedCount,
    orders: orders.deletedCount,
  };
}
