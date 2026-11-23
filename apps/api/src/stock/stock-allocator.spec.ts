import { getConnectionToken, getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { startOfBusinessDay } from '@bloom-builder/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { type Connection, type Model, Types } from 'mongoose';
import { type LotAllocation, StockAllocator, StockShortageError } from './stock-allocator';
import { StockLot, StockLotSchema } from './stock-lot.schema';

// CLAUDE.md "Definition of done": multi-lot, expired lot, concurrent last-stem purchase, restore.
describe('StockAllocator (FIFO by lot, in-memory replica set)', () => {
  let replSet: MongoMemoryReplSet;
  let moduleRef: TestingModule;
  let allocator: StockAllocator;
  let lots: Model<StockLot>;
  let connection: Connection;

  const delivery = '2026-11-25';

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(replSet.getUri('stock_allocator_test')),
        MongooseModule.forFeature([{ name: StockLot.name, schema: StockLotSchema }]),
      ],
      providers: [StockAllocator],
    }).compile();
    allocator = moduleRef.get(StockAllocator);
    lots = moduleRef.get<Model<StockLot>>(getModelToken(StockLot.name));
    connection = moduleRef.get<Connection>(getConnectionToken());
    await lots.createCollection();
    await lots.syncIndexes();
  });

  afterEach(async () => {
    await lots.deleteMany({});
  });

  afterAll(async () => {
    await moduleRef?.close();
    await replSet?.stop();
  });

  async function lot(
    flowerId: Types.ObjectId,
    opts: { received: string; expires: string; remaining: number },
  ): Promise<Types.ObjectId> {
    const [created] = await lots.create([
      {
        flowerId,
        quantityReceived: Math.max(opts.remaining, 1),
        quantityRemaining: opts.remaining,
        receivedAt: new Date(`${opts.received}T08:00:00+07:00`),
        expiresAt: startOfBusinessDay(opts.expires),
      },
    ]);
    return created!._id;
  }

  const remaining = async (id: Types.ObjectId) =>
    (await lots.findById(id).lean())!.quantityRemaining;

  const allocate = (needs: Record<string, number>, date = delivery) =>
    connection.transaction((session) =>
      allocator.allocate(new Map(Object.entries(needs)), date, session),
    );

  const simplify = (allocations: LotAllocation[]) =>
    allocations.map((a) => ({ lotId: a.lotId.toHexString(), qty: a.qty }));

  it('takes the oldest lot first and continues into the next lots', async () => {
    const rose = new Types.ObjectId();
    // Inserted newest first, so the order comes from receivedAt, not insertion.
    const newest = await lot(rose, {
      received: '2026-11-20',
      expires: '2026-11-30',
      remaining: 10,
    });
    const middle = await lot(rose, { received: '2026-11-18', expires: '2026-11-28', remaining: 2 });
    const oldest = await lot(rose, { received: '2026-11-15', expires: '2026-11-27', remaining: 3 });

    const result = await allocate({ [rose.toHexString()]: 6 });

    expect(simplify(result)).toEqual([
      { lotId: oldest.toHexString(), qty: 3 },
      { lotId: middle.toHexString(), qty: 2 },
      { lotId: newest.toHexString(), qty: 1 },
    ]);
    expect([await remaining(oldest), await remaining(middle), await remaining(newest)]).toEqual([
      0, 0, 9,
    ]);
  });

  it('skips lots that expire before the delivery date (a lot expiring on it is fine)', async () => {
    const rose = new Types.ObjectId();
    const expired = await lot(rose, {
      received: '2026-11-10',
      expires: '2026-11-24',
      remaining: 50,
    });
    const lastDay = await lot(rose, { received: '2026-11-12', expires: delivery, remaining: 1 });
    const fresh = await lot(rose, { received: '2026-11-14', expires: '2026-12-01', remaining: 5 });

    const result = await allocate({ [rose.toHexString()]: 3 });

    expect(simplify(result)).toEqual([
      { lotId: lastDay.toHexString(), qty: 1 },
      { lotId: fresh.toHexString(), qty: 2 },
    ]);
    expect(await remaining(expired)).toBe(50);
  });

  it('reports every short flower and changes nothing', async () => {
    const rose = new Types.ObjectId();
    const tulip = new Types.ObjectId();
    const lily = new Types.ObjectId();
    const roseLot = await lot(rose, {
      received: '2026-11-15',
      expires: '2026-11-30',
      remaining: 2,
    });
    await lot(tulip, { received: '2026-11-15', expires: '2026-11-20', remaining: 9 }); // expired
    const lilyLot = await lot(lily, {
      received: '2026-11-15',
      expires: '2026-11-30',
      remaining: 9,
    });

    const error = await allocate({
      [rose.toHexString()]: 3,
      [tulip.toHexString()]: 1,
      [lily.toHexString()]: 2,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(StockShortageError);
    expect(
      [...(error as StockShortageError).shortages].sort((a, b) =>
        a.flowerId.localeCompare(b.flowerId),
      ),
    ).toEqual(
      [
        { flowerId: rose.toHexString(), needed: 3, available: 2 },
        { flowerId: tulip.toHexString(), needed: 1, available: 0 },
      ].sort((a, b) => a.flowerId.localeCompare(b.flowerId)),
    );
    expect(await remaining(roseLot)).toBe(2);
    expect(await remaining(lilyLot)).toBe(9); // the lily was fine but nothing is taken
  });

  it('sells the last stem once when two checkouts race for it', async () => {
    const rose = new Types.ObjectId();
    const last = await lot(rose, { received: '2026-11-15', expires: '2026-11-30', remaining: 1 });

    const results = await Promise.allSettled([
      allocate({ [rose.toHexString()]: 1 }),
      allocate({ [rose.toHexString()]: 1 }),
    ]);

    const won = results.filter((r) => r.status === 'fulfilled');
    const lost = results.filter((r) => r.status === 'rejected');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toBeInstanceOf(StockShortageError);
    expect(await remaining(last)).toBe(0);
  });

  it('sells exactly the stock when many checkouts race across several lots', async () => {
    const rose = new Types.ObjectId();
    const a = await lot(rose, { received: '2026-11-15', expires: '2026-11-30', remaining: 2 });
    const b = await lot(rose, { received: '2026-11-16', expires: '2026-11-30', remaining: 3 });

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => allocate({ [rose.toHexString()]: 1 })),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect([await remaining(a), await remaining(b)]).toEqual([0, 0]);
  });

  it('gives stems back to the lots they came from', async () => {
    const rose = new Types.ObjectId();
    const tulip = new Types.ObjectId();
    const r1 = await lot(rose, { received: '2026-11-15', expires: '2026-11-30', remaining: 1 });
    const r2 = await lot(rose, { received: '2026-11-16', expires: '2026-11-30', remaining: 4 });
    const t1 = await lot(tulip, { received: '2026-11-15', expires: '2026-11-30', remaining: 3 });
    const other = await lot(rose, { received: '2026-11-17', expires: '2026-11-30', remaining: 7 });

    const taken = await allocate({ [rose.toHexString()]: 3, [tulip.toHexString()]: 2 });
    expect([await remaining(r1), await remaining(r2), await remaining(t1)]).toEqual([0, 2, 1]);

    await connection.transaction((session) => allocator.restore(taken, session));

    expect([await remaining(r1), await remaining(r2), await remaining(t1)]).toEqual([1, 4, 3]);
    expect(await remaining(other)).toBe(7);
  });

  it('rolls the allocation back when the surrounding transaction fails', async () => {
    const rose = new Types.ObjectId();
    const l = await lot(rose, { received: '2026-11-15', expires: '2026-11-30', remaining: 4 });

    await expect(
      connection.transaction(async (session) => {
        await allocator.allocate(new Map([[rose.toHexString(), 2]]), delivery, session);
        throw new Error('order insert failed');
      }),
    ).rejects.toThrow('order insert failed');

    expect(await remaining(l)).toBe(4);
  });
});
