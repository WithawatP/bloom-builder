import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BRAND_NAME } from '@bloom-builder/shared';
import Stripe from 'stripe';
import type { Env } from '../config/env';
import type {
  CancelResult,
  CreatedPayment,
  CreatePaymentInput,
  PaymentProvider,
} from './payment-provider';

/** PAYMENT_PROVIDER=stripe: a THB PaymentIntent paid with PromptPay (docs/SPEC.md §5). */
@Injectable()
export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe' as const;
  private readonly logger = new Logger('Stripe');
  private readonly stripe: Stripe;

  constructor(config: ConfigService<Env, true>) {
    this.stripe = new Stripe(config.get('STRIPE_SECRET_KEY', { infer: true }));
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    const intent = await this.stripe.paymentIntents.create(
      {
        amount: input.amountSatang, // THB is a two-decimal currency: satang
        currency: 'thb',
        allowed_payment_method_types: ['promptpay'],
        receipt_email: input.email,
        description: `${BRAND_NAME} ${input.orderNo}`,
        metadata: { orderId: input.orderId, orderNo: input.orderNo },
      },
      { idempotencyKey: `order-${input.orderId}` },
    );
    if (!intent.client_secret) throw new Error(`PaymentIntent ${intent.id} has no client secret`);
    return { paymentIntentId: intent.id, clientSecret: intent.client_secret };
  }

  async cancelPayment(paymentIntentId: string): Promise<CancelResult> {
    try {
      await this.stripe.paymentIntents.cancel(paymentIntentId);
      return 'canceled';
    } catch (err) {
      // Already succeeded, canceled or processing: look at where it ended up.
      const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
      if (intent.status === 'succeeded') return 'succeeded';
      if (intent.status === 'canceled') return 'canceled';
      this.logger.warn(
        `could not cancel ${paymentIntentId} (${intent.status}): ${err instanceof Error ? err.message : String(err)}`,
      );
      return 'pending';
    }
  }
}
