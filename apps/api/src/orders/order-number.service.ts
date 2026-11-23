import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { formatOrderNo, todayInBusinessTz } from '@bloom-builder/shared';
import type { Model } from 'mongoose';
import { isDuplicateKeyError } from '../common/errors';
import { Counter } from './order.schema';

/**
 * `BB-YYYYMMDD-nnnn`: a per-day counter document incremented atomically ($inc + upsert). Runs
 * outside the checkout transaction so concurrent checkouts don't conflict on it; a checkout that
 * then fails leaves a gap in the sequence, which is fine.
 */
@Injectable()
export class OrderNumberService {
  constructor(@InjectModel(Counter.name) private readonly counters: Model<Counter>) {}

  async next(now: Date = new Date()): Promise<string> {
    const date = todayInBusinessTz(now);
    const _id = `orderNo:${date.replaceAll('-', '')}`;
    for (let attempt = 0; ; attempt++) {
      try {
        const counter = await this.counters
          .findOneAndUpdate(
            { _id },
            { $inc: { seq: 1 } },
            { upsert: true, returnDocument: 'after' },
          )
          .lean<Counter>();
        return formatOrderNo(date, counter!.seq);
      } catch (err) {
        // Two first-of-the-day upserts at once: one gets E11000; retrying increments.
        if (attempt < 3 && isDuplicateKeyError(err)) continue;
        throw err;
      }
    }
  }
}
