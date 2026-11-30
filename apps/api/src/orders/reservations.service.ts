import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type ClientSession, type Connection, type Model, Types } from 'mongoose';
import { ReservationReleaseGate } from '../stock/reservation-release.gate';
import { OrderExpiryService } from './order-expiry.service';
import { OrderPaymentsService, type TransitionResult } from './order-payments.service';
import { type LeanOrder, Order } from './order.schema';

/** At most this many overdue orders are released per read; the rest go with the next one. */
const RELEASE_BATCH = 50;

/**
 * Lazy release of expired reservations (M7, docs/SPEC.md §3). On Vercel nothing runs between
 * requests, so overdue `pending_payment` orders are expired — stems back to their lots — right
 * before stock is read (every SellableStockService read and the admin stock views, through
 * ReservationReleaseGate) and inside the checkout transaction, before stems are allocated. The
 * external cron (POST /internal/expire-reservations) only catches up when nobody reads stock.
 *
 * The release does not wait for the payment provider inside the transaction: open payments are
 * cancelled after the commit (OrderExpiryService.cancelReleasedPayments), and one paid in between
 * becomes a late payment to refund, exactly as when a webhook arrives after the expiry.
 */
@Injectable()
export class ReservationsService implements OnModuleInit {
  /** Concurrent reads on one instance share a single release. */
  private inFlight: Promise<number> | undefined;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    private readonly payments: OrderPaymentsService,
    private readonly expiry: OrderExpiryService,
    private readonly gate: ReservationReleaseGate,
  ) {}

  onModuleInit(): void {
    this.gate.register(() => this.releaseExpired());
  }

  /** Releases overdue reservations in a transaction of its own. Returns how many expired. */
  releaseExpired(now: Date = new Date()): Promise<number> {
    this.inFlight ??= this.release(now).finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async release(now: Date): Promise<number> {
    // The common case — nothing overdue — costs one indexed lookup and no transaction.
    const due = await this.orders.exists({
      status: 'pending_payment',
      reservationExpiresAt: { $lte: now },
    });
    if (!due) return 0;
    let results: TransitionResult[] = [];
    await this.connection.transaction(async (session) => {
      results = await this.releaseExpiredIn(session, now);
    });
    await this.afterCommit(results, now);
    return results.filter((r) => r.kind === 'expired').length;
  }

  /**
   * Inside the caller's transaction (checkout): expires overdue orders holding stems of
   * `flowerIds` (all flowers when omitted). If the transaction aborts, so does the release; after it
   * commits, pass the results to `afterCommit`. Safe if a transaction is retried: each attempt
   * starts from the committed state.
   */
  async releaseExpiredIn(
    session: ClientSession,
    now: Date,
    flowerIds?: readonly string[],
  ): Promise<TransitionResult[]> {
    const overdue = await this.orders
      .find({
        status: 'pending_payment',
        reservationExpiresAt: { $lte: now },
        ...(flowerIds
          ? { 'lotAllocations.flowerId': { $in: flowerIds.map((id) => new Types.ObjectId(id)) } }
          : {}),
      })
      .sort({ reservationExpiresAt: 1 })
      .limit(RELEASE_BATCH)
      .session(session)
      .lean<LeanOrder[]>();
    const results: TransitionResult[] = [];
    for (const order of overdue) {
      results.push(await this.payments.expireInTransaction(order, now, session));
    }
    return results;
  }

  /** Snapshots and open payments of released orders, once their transaction committed. */
  async afterCommit(results: readonly TransitionResult[], now: Date = new Date()): Promise<void> {
    const expired: LeanOrder[] = [];
    for (const result of results) {
      await this.payments.afterCommit(result);
      if (result.kind === 'expired' && result.order.payment.paymentIntentId) {
        expired.push(result.order);
      }
    }
    if (expired.length > 0) await this.expiry.cancelReleasedPayments(expired, now);
  }
}
