import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection, Types } from 'mongoose';
import { assertCleanupAllowed, cleanupDemoData } from './cleanup-demo';

describe('cleanup:demo', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    connection = await mongoose.createConnection(replSet.getUri('cleanup_demo_test')).asPromise();
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('never runs on production', () => {
    expect(() => assertCleanupAllowed('production', 'bloom-builder-test')).toThrow();
    expect(() => assertCleanupAllowed('development', 'bloom-builder-prod')).toThrow();
    expect(() => assertCleanupAllowed('development', 'bloom-builder-test')).not.toThrow();
  });

  it('returns held stems to lots that still exist and removes orders whose lots are gone', async () => {
    const demo = new Types.ObjectId();
    const keepUser = new Types.ObjectId();
    const lot = new Types.ObjectId();
    const goneLot = new Types.ObjectId(); // replaced by seed --reset-catalog since
    await connection.collection('users').insertMany([
      { _id: demo, email: 'demo-ploy@bloom-builder.local' },
      { _id: keepUser, email: 'someone@example.com' },
    ]);
    await connection.collection('stockLots').insertOne({ _id: lot, quantityRemaining: 10 });
    await connection.collection('orders').insertMany([
      // still holds its stems: 2 go back to the lot, 3 have no lot left
      {
        orderNo: 'BB-20261101-9001',
        userId: demo,
        status: 'delivered',
        lotAllocations: [
          { lotId: lot, qty: 2 },
          { lotId: goneLot, qty: 3 },
        ],
      },
      // cancelled: it already gave its stems back
      {
        orderNo: 'BB-20261101-9002',
        userId: demo,
        status: 'cancelled',
        lotAllocations: [{ lotId: lot, qty: 4 }],
      },
      { orderNo: 'BB-20261101-0001', userId: keepUser, status: 'paid', lotAllocations: [] },
    ]);
    const counts = { orders: 2, stemsReturned: 2, lots: 1, stemsWithoutLot: 3, lotsMissing: 1 };

    expect(await cleanupDemoData(connection, { dryRun: true })).toMatchObject(counts);
    expect(await connection.collection('orders').countDocuments()).toBe(3);

    expect(await cleanupDemoData(connection)).toMatchObject({ ...counts, users: 1 });
    const kept = await connection.collection('stockLots').findOne({ _id: lot });
    expect(kept?.quantityRemaining).toBe(12);
    expect(await connection.collection('stockLots').countDocuments({ _id: goneLot })).toBe(0);
    expect(await connection.collection('orders').distinct('orderNo')).toEqual(['BB-20261101-0001']);

    // safe to re-run
    expect(await cleanupDemoData(connection)).toMatchObject({ orders: 0, stemsReturned: 0 });
  });
});
