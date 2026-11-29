import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model, Types } from 'mongoose';
import { isDuplicateKeyError } from '../common/errors';
import { SNAPSHOT_STORAGE, type SnapshotStorage } from '../snapshots/snapshot-storage';
import { StockAllocator } from '../stock/stock-allocator';
import { type LeanOrder, Order, ProcessedEvent, type StatusActor } from './order.schema';

/** What the payment provider reported. */
export type PaymentOutcome = 'succeeded' | 'failed' | 'canceled';

export type TransitionResult =
  /** pending_payment → paid */
  | { kind: 'paid'; order: LeanOrder }
  /** pending_payment → expired, stems back in their lots */
  | { kind: 'expired'; order: LeanOrder }
  /** Paid after the order had already expired: recorded on the payment for a refund. */
  | { kind: 'late_payment'; order: LeanOrder }
  /** Nothing to do (the order had already moved on, or is not ours). */
  | { kind: 'noop' };

export type EventResult = TransitionResult | { kind: 'duplicate' };

/**
 * Moves an order out of `pending_payment` (docs/SPEC.md §5): paid on success; expired with the
 * stems returned to their lots on failure, cancellation or timeout. Each change is one transaction
 * with a conditional update on the status, so the webhook, the mock endpoints and the expiry job
 * can race without double-restoring stock. Every status change is appended to statusHistory.
 */
@Injectable()
export class OrderPaymentsService {
  private readonly logger = new Logger('OrderPayments');

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(ProcessedEvent.name) private readonly processed: Model<ProcessedEvent>,
    private readonly allocator: StockAllocator,
    @Inject(SNAPSHOT_STORAGE) private readonly snapshots: SnapshotStorage,
  ) {}

  /**
   * A provider event (Stripe webhook or mock outcome), applied at most once per `eventId`: the id
   * is stored in `processedEvents` in the same transaction as the order change.
   */
  async handleEvent(event: {
    id: string;
    type: string;
    paymentIntentId: string;
    outcome: PaymentOutcome;
    now?: Date;
  }): Promise<EventResult> {
    const now = event.now ?? new Date();
    let result: TransitionResult;
    try {
      result = await this.connection.transaction(async (session) => {
        await this.processed.create([{ _id: event.id, type: event.type, processedAt: now }], {
          session,
        });
        const order = await this.orders
          .findOne({ 'payment.paymentIntentId': event.paymentIntentId })
          .session(session)
          .lean<LeanOrder>();
        if (!order) return { kind: 'noop' } as const;
        return this.transition(order, event.outcome, 'payment', now, session);
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) return { kind: 'duplicate' };
      throw err;
    }
    await this.afterCommit(result);
    return result;
  }

  /** The same transition for an order by id (expiry job, failed payment creation). */
  async settle(
    orderId: Types.ObjectId,
    outcome: PaymentOutcome,
    by: StatusActor,
    now: Date = new Date(),
  ): Promise<TransitionResult> {
    const result = await this.connection.transaction(async (session) => {
      const order = await this.orders.findById(orderId).session(session).lean<LeanOrder>();
      if (!order) return { kind: 'noop' } as const;
      return this.transition(order, outcome, by, now, session);
    });
    await this.afterCommit(result);
    return result;
  }

  /**
   * (M7) Expires an overdue `pending_payment` order inside the caller's transaction, without asking
   * the payment provider first (a lazy release before a stock read or a checkout). An open payment
   * is marked `providerCancelPending` for the caller to cancel once the transaction committed. Call
   * `afterCommit` with the result after the commit.
   */
  expireInTransaction(order: LeanOrder, now: Date, session: ClientSession) {
    return this.transition(order, 'canceled', 'system', now, session, {
      providerCancelPending: order.payment.paymentIntentId !== null,
    });
  }

  private async transition(
    order: LeanOrder,
    outcome: PaymentOutcome,
    by: StatusActor,
    now: Date,
    session: ClientSession,
    { providerCancelPending = false } = {},
  ): Promise<TransitionResult> {
    if (outcome === 'succeeded') {
      const res = await this.orders.updateOne(
        { _id: order._id, status: 'pending_payment' },
        {
          $set: { status: 'paid', 'payment.status': 'succeeded', 'payment.paidAt': now },
          $push: { statusHistory: { status: 'paid', at: now, by } },
        },
        { session },
      );
      if (res.modifiedCount === 1) return { kind: 'paid', order };
      if (order.status === 'expired' && order.payment.status !== 'succeeded') {
        await this.orders.updateOne(
          { _id: order._id },
          {
            $set: {
              'payment.status': 'succeeded',
              'payment.paidAt': now,
              'payment.refundStatus': 'manual_required',
            },
          },
          { session },
        );
        return { kind: 'late_payment', order };
      }
      return { kind: 'noop' };
    }

    const res = await this.orders.updateOne(
      { _id: order._id, status: 'pending_payment' },
      {
        $set: {
          status: 'expired',
          'payment.status': outcome,
          ...(providerCancelPending ? { 'payment.providerCancelPending': true } : {}),
        },
        $push: { statusHistory: { status: 'expired', at: now, by } },
      },
      { session },
    );
    if (res.modifiedCount !== 1) return { kind: 'noop' };
    await this.allocator.restore(order.lotAllocations, session);
    return { kind: 'expired', order };
  }

  /** Snapshot housekeeping, after the transaction committed (storage is not transactional). */
  async afterCommit(result: TransitionResult): Promise<void> {
    if (result.kind === 'late_payment') {
      this.logger.warn(
        `${result.order.orderNo} was paid after it expired (stock already returned) — refund it`,
      );
      return;
    }
    if (result.kind !== 'paid' && result.kind !== 'expired') return;
    const { _id, snapshotKey, orderNo } = result.order;
    if (!snapshotKey) return;
    try {
      if (result.kind === 'paid') {
        const key = await this.snapshots.makePermanent(snapshotKey);
        await this.orders.updateOne({ _id }, { $set: { snapshotKey: key } });
      } else {
        await this.snapshots.remove(snapshotKey);
        await this.orders.updateOne({ _id }, { $set: { snapshotKey: null } });
      }
    } catch (err) {
      // The order itself is settled; a pending snapshot just stays where it is.
      this.logger.error(
        `snapshot of ${orderNo} (${result.kind}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
