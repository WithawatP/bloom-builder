import type { PaymentProviderName } from '@bloom-builder/shared';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface CreatePaymentInput {
  orderId: string;
  orderNo: string;
  amountSatang: number;
  email: string;
}

export interface CreatedPayment {
  /** Stripe PaymentIntent id or mock payment id; stored on the order. */
  paymentIntentId: string;
  /** Stripe: for `confirmPromptPayPayment` on the web. null for the mock. */
  clientSecret: string | null;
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
  createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;
  cancelPayment(paymentIntentId: string): Promise<CancelResult>;
}
