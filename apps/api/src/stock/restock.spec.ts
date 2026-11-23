import { startOfBusinessDay } from '@bloom-builder/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection, Types } from 'mongoose';
import { SEED_FLOWERS } from '../seed/seed-data';
import {
  assertRestockAllowed,
  parseRestockArgs,
  RESTOCK_DEFAULT_QTY,
  restockSeedFlowers,
} from './restock';

// 2026-11-23 10:00 in Bangkok.
const NOW = new Date('2026-11-23T03:00:00Z');

describe('restock', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  const ids = new Map<string, Types.ObjectId>();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    connection = await mongoose.createConnection(replSet.getUri('restock_test')).asPromise();
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  beforeEach(async () => {
    await connection.collection('flowers').deleteMany({});
    await connection.collection('stockLots').deleteMany({});
    ids.clear();
    for (const flower of SEED_FLOWERS) {
      const id = new Types.ObjectId();
      ids.set(flower.slug, id);
      await connection
        .collection('flowers')
        .insertOne({ _id: id, slug: flower.slug, isActive: true, deletedAt: null });
    }
  });

  const lots = () => connection.collection('stockLots');
  const lot = (slug: string, remaining: number, expires: string, receivedAt = NOW) => ({
    flowerId: ids.get(slug),
    quantityReceived: remaining,
    quantityRemaining: remaining,
    receivedAt,
    expiresAt: startOfBusinessDay(expires),
  });

  it('parses --until and --qty, and rejects anything else', () => {
    expect(parseRestockArgs([])).toEqual({});
    expect(parseRestockArgs(['--', '--until=2026-11-27', '--qty=12'])).toEqual({
      until: '2026-11-27',
      qty: 12,
    });
    expect(() => parseRestockArgs(['--until=27/11/2026'])).toThrow('YYYY-MM-DD');
    expect(() => parseRestockArgs(['--until=2026-02-30'])).toThrow('YYYY-MM-DD');
    expect(() => parseRestockArgs(['--qty=0'])).toThrow('--qty');
    expect(() => parseRestockArgs(['--qty=2.5'])).toThrow('--qty');
    expect(() => parseRestockArgs(['--qty=1e3'])).toThrow('--qty');
    expect(() => parseRestockArgs(['--force'])).toThrow('Unknown argument');
  });

  it('never runs in production', () => {
    expect(() => assertRestockAllowed('production', 'bloom-builder-dev')).toThrow('production');
    expect(() => assertRestockAllowed('development', 'bloom-builder-prod')).toThrow('production');
    expect(() => assertRestockAllowed('development', 'bloom-builder-dev')).not.toThrow();
    expect(() => assertRestockAllowed('test', 'bloom-builder-test')).not.toThrow();
  });

  it('tops every seed flower but the sold-out one up to qty stems good on until (default +7)', async () => {
    // Tulip: 10 still good on the 30th, 5 that expire on the 25th, 9 already expired.
    await lots().insertMany([
      lot('tulip', 10, '2026-12-01'),
      lot('tulip', 5, '2026-11-25'),
      lot('tulip', 9, '2026-11-20'),
    ]);
    const summary = await restockSeedFlowers(connection, { now: NOW });
    expect(summary.until).toBe('2026-11-30');
    expect(summary.qty).toBe(RESTOCK_DEFAULT_QTY);
    const sellableSlugs = SEED_FLOWERS.filter((f) => !f.soldOut).map((f) => f.slug);
    expect(summary.rows.map((r) => r.slug)).toEqual(sellableSlugs);
    expect(summary.rows.find((r) => r.slug === 'tulip')).toEqual({
      slug: 'tulip',
      before: 10,
      added: 20,
      sellableUntil: 30,
      sellableTomorrow: 35, // + the 5 that are still good tomorrow
    });
    for (const row of summary.rows) expect(row.sellableUntil).toBe(30);

    // The new lot: received now, expiring on until, marked as a restock.
    const added = await lots().findOne({ flowerId: ids.get('tulip'), note: /^\[restock\]/ });
    expect(added).toMatchObject({
      quantityReceived: 20,
      quantityRemaining: 20,
      receivedAt: NOW,
      expiresAt: startOfBusinessDay('2026-11-30'),
      note: '[restock] tulip 2026-11-23',
      createdBy: null,
    });
    // Lily (meant to be sold out) gets nothing.
    expect(await lots().countDocuments({ flowerId: ids.get('lily') })).toBe(0);
  });

  it('adds nothing when run again, until the stock runs low', async () => {
    await restockSeedFlowers(connection, { until: '2026-11-27', qty: 12, now: NOW });
    const count = await lots().countDocuments();
    const again = await restockSeedFlowers(connection, { until: '2026-11-27', qty: 12, now: NOW });
    expect(again.rows.every((r) => r.added === 0 && r.before === 12)).toBe(true);
    expect(await lots().countDocuments()).toBe(count);

    // Two tulips sold: topped up by two.
    await lots().updateOne({ flowerId: ids.get('tulip') }, { $inc: { quantityRemaining: -2 } });
    const third = await restockSeedFlowers(connection, { until: '2026-11-27', qty: 12, now: NOW });
    expect(third.rows.find((r) => r.slug === 'tulip')).toMatchObject({ before: 10, added: 2 });
    expect(third.rows.filter((r) => r.added > 0)).toHaveLength(1);
  });

  it('skips deleted and inactive flowers, and refuses a date in the past', async () => {
    await connection
      .collection('flowers')
      .updateOne({ slug: 'peony' }, { $set: { isActive: false } });
    await connection
      .collection('flowers')
      .updateOne({ slug: 'daisy' }, { $set: { deletedAt: NOW } });
    const summary = await restockSeedFlowers(connection, { now: NOW });
    expect(summary.rows.map((r) => r.slug)).not.toContain('peony');
    expect(summary.rows.map((r) => r.slug)).not.toContain('daisy');
    await expect(restockSeedFlowers(connection, { until: '2026-11-22', now: NOW })).rejects.toThrow(
      'before today',
    );
  });
});
