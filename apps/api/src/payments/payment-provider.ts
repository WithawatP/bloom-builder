import type { PaymentProviderName } from '@bloom-builder/shared';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface CreatePaymentInput {
  orderId: string;
  orderNo: string;
  amountSatang: number;
  email: string;
}

/**
 * The QR code a provider gives for a payment waiting to be scanned (M7.1): Stripe's
 * `next_action.promptpay_display_qr_code` links. Stored on the order (`payment.qr`) so polling the
 * order does not call Stripe each time; the image itself stays at Stripe.
 */
export interface ProviderQr {
  imageUrlPng: string | null;
  imageUrlSvg: string | null;
  /**
   * Absolute (Stripe), or a path on this api starting with `/` (the mock's test page), resolved
   * against the origin each request came in on — like local snapshots.
   */
  hostedInstructionsUrl: string;
  expiresAt: Date | null;
}

export interface CreatedPayment {
  /** Stripe PaymentIntent id or mock payment id; stored on the order. */
  paymentIntentId: string;
  /** The QR to show, when the provider gave one straight away; null = ask again later. */
  qr: ProviderQr | null;
}

/**
 * Result of cancelling an unpaid payment when its reservation expires: `canceled`, or `succeeded`
 * when it was paid in the meantime (the order becomes paid instead), or `pending` when the provider
 * is still processing it (try again on the next run).
 */
export type CancelResult = 'canceled' | 'succeeded' | 'pending';

/** Selected by PAYMENT_PROVIDER (docs/SPEC.md §5). */
export interface PaymentProvider {
  readonly name: PaymentProviderName;
  /**
   * Test payments (Stripe `sk_test_` key, or the mock): their QR cannot be paid from a banking
   * app, so the web shows a QR of the hosted test page instead (M7.1).
   */
  readonly testMode: boolean;
  createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;
  /**
   * The QR of a payment still waiting, confirming it again when it has none (e.g. an order made
   * before M7.1, or a failed attempt); null when the payment is no longer waiting for a scan.
   */
  paymentQr(paymentIntentId: string): Promise<ProviderQr | null>;
  cancelPayment(paymentIntentId: string): Promise<CancelResult>;
}
