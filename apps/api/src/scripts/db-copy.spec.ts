import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection, Types } from 'mongoose';
import { assertDbCopyAllowed, copyDatabase, parseDbCopyArgs } from './db-copy';

describe('db:copy', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    connection = await mongoose.createConnection(replSet.getUri('copy_src')).asPromise();
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('parses and checks the arguments', () => {
    expect(parseDbCopyArgs(['--from=bloom-builder', '--to=bloom-builder-dev'])).toEqual({
      from: 'bloom-builder',
      to: 'bloom-builder-dev',
    });
    expect(() => parseDbCopyArgs(['--from=a'])).toThrow('Usage');
    expect(() => parseDbCopyArgs(['--from=a', '--to=a'])).toThrow('different');
    expect(() => parseDbCopyArgs(['--from=a', '--to=a b'])).toThrow('valid');
    expect(() => assertDbCopyAllowed('development', 'bloom-builder-prod')).toThrow('production');
    expect(() => assertDbCopyAllowed('production', 'bloom-builder-dev')).toThrow('production');
    expect(() => assertDbCopyAllowed('development', 'bloom-builder-dev')).not.toThrow();
  });

  it('copies documents and indexes, leaves the source alone, and refuses a non-empty target', async () => {
    const src = connection.getClient().db('copy_src');
    const users = Array.from({ length: 2500 }, (_, i) => ({
      _id: new Types.ObjectId(),
      email: `u${i}@example.com`,
    }));
    await src.collection('users').insertMany(users);
    await src.collection('users').createIndex({ email: 1 }, { unique: true });
    await src.collection('refreshSessions').insertOne({ expiresAt: new Date(Date.now() + 1e9) });
    await src
      .collection('refreshSessions')
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await src.createCollection('empty');

    const summary = await copyDatabase(connection, { from: 'copy_src', to: 'copy_dst' });
    expect(summary.ok).toBe(true);
    expect(summary.rows.map((r) => [r.collection, r.source, r.target, r.indexes])).toEqual([
      ['empty', 0, 0, 1],
      ['refreshSessions', 1, 1, 2],
      ['users', 2500, 2500, 2],
    ]);

    const dst = connection.getClient().db('copy_dst');
    const ttl = (await dst.collection('refreshSessions').listIndexes().toArray()).find(
      (i) => i.name === 'expiresAt_1',
    );
    expect(ttl?.expireAfterSeconds).toBe(0);
    const unique = (await dst.collection('users').listIndexes().toArray()).find(
      (i) => i.name === 'email_1',
    );
    expect(unique?.unique).toBe(true);
    expect(await src.collection('users').countDocuments()).toBe(2500);

    await expect(copyDatabase(connection, { from: 'copy_src', to: 'copy_dst' })).rejects.toThrow(
      'already has',
    );
  });
});
