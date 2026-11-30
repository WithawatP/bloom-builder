import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
  type ProviderQr,
} from '../payments/payment-provider';
import { type LeanOrder, Order } from './order.schema';

/**
 * The PromptPay QR of a `pending_payment` order (M7.1). Checkout stores the one the provider gave;
 * an order without one (made before M7.1, or the provider gave none yet) or whose QR expired asks
 * the provider again — Stripe retrieves the PaymentIntent and confirms it again if needed — and
 * keeps the answer, so polling the order every few seconds does not call Stripe each time.
 */
@Injectable()
export class PaymentQrService {
  private readonly logger = new Logger('PaymentQr');

  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  get testMode(): boolean {
    return this.provider.testMode;
  }

  async forOrder(order: LeanOrder, now = new Date()): Promise<ProviderQr | null> {
    const { payment } = order;
    if (order.status !== 'pending_payment' || order.reservationExpiresAt <= now) return null;
    const stored = payment.qr ?? null;
    if (stored && !(stored.expiresAt && stored.expiresAt <= now)) return stored;
    // No payment yet (checkout still talking to the provider), or one from another provider
    // (PAYMENT_PROVIDER changed since): nothing to ask.
    if (!payment.paymentIntentId || payment.provider !== this.provider.name) return null;
    let qr: ProviderQr | null;
    try {
      qr = await this.provider.paymentQr(payment.paymentIntentId);
    } catch (err) {
      // The page keeps polling and asks again; it says "waiting" meanwhile.
      this.logger.warn(
        `QR for ${order.orderNo}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
    if (qr) {
      await this.orders.updateOne(
        { _id: order._id, status: 'pending_payment' },
        { $set: { 'payment.qr': qr } },
      );
    }
    return qr;
  }
}
