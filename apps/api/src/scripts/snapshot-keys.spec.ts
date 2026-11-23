import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection, Types } from 'mongoose';
import { migrateSnapshotKeys } from './snapshot-keys';

const FILE = '6b0409a14c0c581b8f9e7da5-2e76f9803df2caf3.webp';
const BLOB = `https://abc123.public.blob.vercel-storage.com/snapshots/${FILE}`;

describe('migrate:snapshot-keys', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    connection = await mongoose.createConnection(replSet.getUri('snapshot_keys')).asPromise();
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('keeps only the key: fills it from the old URL where missing, drops the URL', async () => {
    const orders = connection.collection('orders');
    const ids = Array.from({ length: 6 }, () => new Types.ObjectId());
    await orders.insertMany([
      // Paid, local, key already there (the usual case).
      {
        _id: ids[0],
        snapshotKey: `orders/${FILE}`,
        snapshotImageUrl: `http://localhost:4000/snapshots/orders/${FILE}`,
      },
      // Old URL on a LAN IP, key missing.
      {
        _id: ids[1],
        snapshotKey: null,
        snapshotImageUrl: `http://192.168.1.5:4000/snapshots/orders/${FILE}`,
      },
      // Vercel Blob, key missing.
      { _id: ids[2], snapshotImageUrl: BLOB },
      // Expired: the URL was cleared, the key (file being removed) stays.
      { _id: ids[3], snapshotKey: `pending/${FILE}`, snapshotImageUrl: null },
      // Something unrecognised: the URL goes, no key is invented.
      { _id: ids[4], snapshotKey: null, snapshotImageUrl: 'https://elsewhere.example/x.webp' },
      // Already migrated.
      { _id: ids[5], snapshotKey: `orders/${FILE}` },
    ]);

    expect(await migrateSnapshotKeys(connection)).toEqual({ scanned: 5, keyed: 2, unset: 5 });
    const rows = await orders.find({}, { sort: { _id: 1 } }).toArray();
    expect(rows.every((r) => !('snapshotImageUrl' in r))).toBe(true);
    expect(rows.map((r) => r.snapshotKey ?? null)).toEqual([
      `orders/${FILE}`,
      `orders/${FILE}`,
      BLOB,
      `pending/${FILE}`,
      null,
      `orders/${FILE}`,
    ]);

    // Re-running finds nothing.
    expect(await migrateSnapshotKeys(connection)).toEqual({ scanned: 0, keyed: 0, unset: 0 });
  });
});
