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
  ProviderQr,
} from './payment-provider';

/** Test keys (secret or restricted) — never a live one. */
export const isStripeTestKey = (key: string) => /^(sk|rk)_test_/.test(key);

/**
 * The PromptPay QR from a PaymentIntent waiting for its scan (`requires_action` with
 * `next_action.promptpay_display_qr_code`), or null. Stripe's types have no expiry for PromptPay;
 * an `expires_at` (unix seconds) is read if Stripe ever sends one.
 */
export function stripeQr(intent: Stripe.PaymentIntent): ProviderQr | null {
  const action = intent.status === 'requires_action' ? intent.next_action : null;
  const qr = action?.type === 'promptpay_display_qr_code' ? action.promptpay_display_qr_code : null;
  if (!qr?.hosted_instructions_url) return null;
  const expiresAt = (qr as { expires_at?: unknown }).expires_at;
  return {
    imageUrlPng: qr.image_url_png || null,
    imageUrlSvg: qr.image_url_svg || null,
    hostedInstructionsUrl: qr.hosted_instructions_url,
    expiresAt: typeof expiresAt === 'number' ? new Date(expiresAt * 1000) : null,
  };
}

/**
 * PAYMENT_PROVIDER=stripe: a THB PaymentIntent paid with PromptPay (docs/SPEC.md §5), confirmed
 * here on the server so its QR comes back in `next_action` and our order page shows it (M7.1) —
 * the web no longer loads Stripe.js.
 */
@Injectable()
export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe' as const;
  readonly testMode: boolean;
  private readonly logger = new Logger('Stripe');
  private readonly stripe: Stripe;

  constructor(config: ConfigService<Env, true>, stripe?: Stripe) {
    const key = config.get('STRIPE_SECRET_KEY', { infer: true });
    this.testMode = isStripeTestKey(key);
    this.stripe = stripe ?? new Stripe(key);
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    const intent = await this.stripe.paymentIntents.create(
      {
        amount: input.amountSatang, // THB is a two-decimal currency: satang
        currency: 'thb',
        allowed_payment_method_types: ['promptpay'],
        payment_method_data: { type: 'promptpay', billing_details: { email: input.email } },
        confirm: true,
        receipt_email: input.email,
        description: `${BRAND_NAME} ${input.orderNo}`,
        metadata: { orderId: input.orderId, orderNo: input.orderNo },
      },
      { idempotencyKey: `order-${input.orderId}-qr` },
    );
    return { paymentIntentId: intent.id, qr: stripeQr(intent) };
  }

  async paymentQr(paymentIntentId: string): Promise<ProviderQr | null> {
    const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    const qr = stripeQr(intent);
    if (qr || intent.status !== 'requires_payment_method') return qr;
    // Never confirmed (an order from before M7.1) or the last attempt failed: confirm again.
    const email = intent.receipt_email;
    if (!email) {
      this.logger.warn(`${paymentIntentId} has no receipt email to confirm PromptPay with`);
      return null;
    }
    const confirmed = await this.stripe.paymentIntents.confirm(paymentIntentId, {
      payment_method_data: { type: 'promptpay', billing_details: { email } },
    });
    return stripeQr(confirmed);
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
