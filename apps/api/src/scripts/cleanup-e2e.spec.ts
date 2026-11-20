import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection, Types } from 'mongoose';
import { cleanupE2eAccounts, E2E_ACCOUNT_EMAIL } from './cleanup-e2e';

describe('cleanup:e2e', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    connection = await mongoose.createConnection(replSet.getUri('cleanup_test')).asPromise();
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('matches only the Playwright presets accounts', () => {
    expect(E2E_ACCOUNT_EMAIL.test('presets-e2e-desktop-1763650000000@example.com')).toBe(true);
    expect(E2E_ACCOUNT_EMAIL.test('presets-screens-mobile-1763650000000@example.com')).toBe(true);
    for (const other of [
      'demo@bloom-builder.local',
      'presets-e2e-x@example.org',
      'my-presets-e2e-x@example.com',
      'presets-e2e@example.com.evil',
      'user1-123@example.com',
    ]) {
      expect(E2E_ACCOUNT_EMAIL.test(other)).toBe(false);
    }
  });

  it('removes those accounts with their presets and sessions, and nothing else', async () => {
    const e2e = new Types.ObjectId();
    const screens = new Types.ObjectId();
    const keep = new Types.ObjectId();
    await connection.collection('users').insertMany([
      { _id: e2e, email: 'presets-e2e-desktop-1@example.com' },
      { _id: screens, email: 'presets-screens-mobile-2@example.com' },
      { _id: keep, email: 'demo@bloom-builder.local' },
    ]);
    await connection
      .collection('presets')
      .insertMany([{ userId: e2e }, { userId: screens }, { userId: screens }, { userId: keep }]);
    await connection.collection('refreshSessions').insertMany([{ userId: e2e }, { userId: keep }]);

    expect(await cleanupE2eAccounts(connection)).toEqual({
      users: 2,
      presets: 3,
      sessions: 1,
      orders: 0,
    });
    expect(await connection.collection('users').countDocuments()).toBe(1);
    expect(await connection.collection('presets').countDocuments({ userId: keep })).toBe(1);
    expect(await connection.collection('refreshSessions').countDocuments({ userId: keep })).toBe(1);

    // Re-running is a no-op.
    expect(await cleanupE2eAccounts(connection)).toEqual({
      users: 0,
      presets: 0,
      sessions: 0,
      orders: 0,
    });
  });
});
