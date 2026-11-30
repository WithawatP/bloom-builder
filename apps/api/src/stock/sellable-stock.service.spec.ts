import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { startOfBusinessDay } from '@bloom-builder/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { type Model, Types } from 'mongoose';
import { ReservationReleaseGate } from './reservation-release.gate';
import { SellableStockService } from './sellable-stock.service';
import { StockLot, StockLotSchema } from './stock-lot.schema';

describe('SellableStockService (in-memory replica set rs0)', () => {
  let replSet: MongoMemoryReplSet;
  let moduleRef: TestingModule;
  let service: SellableStockService;
  let lots: Model<StockLot>;

  const delivery = '2026-11-20';

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(replSet.getUri('sellable_stock_test')),
        MongooseModule.forFeature([{ name: StockLot.name, schema: StockLotSchema }]),
      ],
      providers: [SellableStockService, ReservationReleaseGate, ReservationReleaseGate],
    }).compile();
    service = moduleRef.get(SellableStockService);
    lots = moduleRef.get<Model<StockLot>>(getModelToken(StockLot.name));
  });

  afterEach(async () => {
    await lots.deleteMany({});
  });

  afterAll(async () => {
    await moduleRef?.close();
    await replSet?.stop();
  });

  function lot(
    flowerId: Types.ObjectId,
    expires: string,
    quantityRemaining: number,
    quantityReceived = Math.max(quantityRemaining, 1),
  ) {
    return {
      flowerId,
      quantityReceived,
      quantityRemaining,
      receivedAt: new Date('2026-11-10T08:00:00+07:00'),
      expiresAt: startOfBusinessDay(expires),
    };
  }

  it('sums quantityRemaining across several lots', async () => {
    const rose = new Types.ObjectId();
    await lots.create([
      lot(rose, '2026-11-20', 5),
      lot(rose, '2026-11-22', 7),
      lot(rose, '2026-12-01', 3),
    ]);
    expect(await service.forFlower(rose, delivery)).toBe(15);
  });

  it('skips lots that expire before the delivery date', async () => {
    const rose = new Types.ObjectId();
    await lots.create([
      lot(rose, '2026-11-19', 50), // expired by the 20th
      lot(rose, '2026-11-15', 50), // long expired
      lot(rose, '2026-11-21', 4),
    ]);
    expect(await service.forFlower(rose, delivery)).toBe(4);
  });

  it('counts a lot that expires on the delivery date itself', async () => {
    const rose = new Types.ObjectId();
    await lots.create([lot(rose, delivery, 6)]);
    expect(await service.forFlower(rose, delivery)).toBe(6);
    expect(await service.forFlower(rose, '2026-11-21')).toBe(0);
  });

  it('ignores empty lots and other flowers', async () => {
    const rose = new Types.ObjectId();
    const tulip = new Types.ObjectId();
    await lots.create([lot(rose, '2026-11-25', 0, 20), lot(tulip, '2026-11-25', 9)]);
    expect(await service.forFlower(rose, delivery)).toBe(0);
    expect(await service.forFlower(tulip, delivery)).toBe(9);
  });

  it('returns 0 for a flower without lots', async () => {
    expect(await service.forFlower(new Types.ObjectId(), delivery)).toBe(0);
  });

  it('computes many flowers in one query, defaulting missing ones to 0', async () => {
    const rose = new Types.ObjectId();
    const tulip = new Types.ObjectId();
    const lily = new Types.ObjectId();
    await lots.create([
      lot(rose, '2026-11-25', 2),
      lot(rose, '2026-11-26', 3),
      lot(tulip, '2026-11-01', 9),
    ]);

    const map = await service.forFlowers([rose, tulip, lily.toHexString()], delivery);
    expect(Object.fromEntries(map)).toEqual({
      [rose.toHexString()]: 5,
      [tulip.toHexString()]: 0,
      [lily.toHexString()]: 0,
    });
    expect((await service.forFlowers([], delivery)).size).toBe(0);
  });

  it('can run inside a transaction session', async () => {
    const rose = new Types.ObjectId();
    await lots.create([lot(rose, '2026-11-25', 8)]);
    const session = await lots.db.startSession();
    try {
      await session.withTransaction(async () => {
        await lots.updateOne({ flowerId: rose }, { $inc: { quantityRemaining: -3 } }, { session });
        // Sees its own uncommitted write.
        expect(await service.forFlower(rose, delivery, { session })).toBe(5);
      });
    } finally {
      await session.endSession();
    }
    expect(await service.forFlower(rose, delivery)).toBe(5);
  });
});
