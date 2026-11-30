import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import {
  type CancelResult,
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../payments/payment-provider';
import { OrderPaymentsService } from './order-payments.service';
import { type LeanOrder, Order } from './order.schema';

export interface ExpirySummary {
  expired: number;
  /** Paid at the last moment: the provider refused to cancel a payment that had succeeded. */
  paid: number;
  /** Still processing at the provider; retried on the next run. */
  skipped: number;
}

export interface ProviderCancelSummary {
  /** Open payments of lazily released orders cancelled at the provider. */
  canceled: number;
  /** Paid after the order had been released: recorded for a refund (late payment). */
  latePayments: number;
  /** Provider unreachable or still processing; retried on the next run. */
  retry: number;
}

export type ExpiryRunSummary = ExpirySummary & { providerCancels: ProviderCancelSummary };

/**
 * `pending_payment` orders past `reservationExpiresAt` are cancelled at the provider and expire,
 * their stems going back to the lots they came from (CLAUDE.md rule 5) — every minute in a
 * long-running api, and on POST /internal/expire-reservations from an external cron on Vercel (M7),
 * where stock reads also release overdue orders lazily (ReservationsService). Safe to run
 * concurrently with itself, the webhook and other api instances: every change is a conditional
 * update on the status (OrderPaymentsService).
 */
@Injectable()
export class OrderExpiryService {
  private readonly logger = new Logger('OrderExpiry');
  private running = false;

  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly payments: OrderPaymentsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'expire-reservations' })
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.run();
    } catch (err) {
      this.logger.error(err instanceof Error ? err.message : String(err));
    } finally {
      this.running = false;
    }
  }

  /** One expiry run: overdue orders, then open payments left by lazy releases. */
  async run(now: Date = new Date()): Promise<ExpiryRunSummary> {
    const summary = await this.expireOverdue(now);
    const providerCancels = await this.cancelReleasedPayments(undefined, now);
    if (summary.expired + summary.paid + providerCancels.latePayments > 0) {
      this.logger.log(
        `expired ${summary.expired}, paid at the last moment ${summary.paid}, ` +
          `paid after a lazy release ${providerCancels.latePayments}`,
      );
    }
    return { ...summary, providerCancels };
  }

  async expireOverdue(now: Date = new Date()): Promise<ExpirySummary> {
    const overdue = await this.orders
      .find({ status: 'pending_payment', reservationExpiresAt: { $lte: now } })
      .sort({ reservationExpiresAt: 1 })
      .limit(200)
      .lean<LeanOrder[]>();
    const summary: ExpirySummary = { expired: 0, paid: 0, skipped: 0 };
    for (const order of overdue) {
      let cancel: CancelResult = 'canceled';
      const { paymentIntentId, provider } = order.payment;
      // A payment made with another provider (PAYMENT_PROVIDER changed) cannot be reached.
      if (paymentIntentId && provider === this.provider.name) {
        try {
          cancel = await this.provider.cancelPayment(paymentIntentId);
        } catch (err) {
          this.logger.warn(
            `cancel ${order.orderNo}: ${err instanceof Error ? err.message : String(err)}`,
          );
          summary.skipped++;
          continue;
        }
      }
      if (cancel === 'pending') {
        summary.skipped++;
        continue;
      }
      const result =
        cancel === 'succeeded'
          ? await this.payments.settle(order._id, 'succeeded', 'payment', now)
          : await this.payments.settle(order._id, 'canceled', 'system', now);
      if (result.kind === 'expired') summary.expired++;
      if (result.kind === 'paid') summary.paid++;
    }
    return summary;
  }

  /**
   * Cancels the payments that lazily released orders left open (`providerCancelPending`): the given
   * orders right after their release, or every flagged order. A payment that went through anyway
   * becomes a late payment (refund needed), as when the webhook arrives after the expiry.
   */
  async cancelReleasedPayments(
    released?: readonly LeanOrder[],
    now: Date = new Date(),
  ): Promise<ProviderCancelSummary> {
    const orders =
      released ??
      (await this.orders
        .find({ status: 'expired', 'payment.providerCancelPending': true })
        .limit(200)
        .lean<LeanOrder[]>());
    const summary: ProviderCancelSummary = { canceled: 0, latePayments: 0, retry: 0 };
    for (const order of orders) {
      const { paymentIntentId, provider } = order.payment;
      let cancel: CancelResult = 'canceled';
      if (paymentIntentId && provider === this.provider.name) {
        try {
          cancel = await this.provider.cancelPayment(paymentIntentId);
        } catch (err) {
          this.logger.warn(
            `cancel ${order.orderNo}: ${err instanceof Error ? err.message : String(err)}`,
          );
          summary.retry++;
          continue;
        }
      }
      if (cancel === 'pending') {
        summary.retry++;
        continue;
      }
      if (cancel === 'succeeded') {
        const result = await this.payments.settle(order._id, 'succeeded', 'payment', now);
        if (result.kind === 'late_payment') summary.latePayments++;
      } else {
        summary.canceled++;
      }
      await this.orders.updateOne(
        { _id: order._id },
        { $unset: { 'payment.providerCancelPending': 1 } },
      );
    }
    return summary;
  }
}
