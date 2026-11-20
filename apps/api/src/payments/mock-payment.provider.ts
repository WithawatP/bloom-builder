import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  CancelResult,
  CreatedPayment,
  CreatePaymentInput,
  PaymentProvider,
} from './payment-provider';

/**
 * PAYMENT_PROVIDER=mock (development only): no money moves. The web shows a fake QR code and
 * settles the payment through POST /payments/mock/:id/succeed|fail, which runs the same handler as
 * the Stripe webhook.
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const;

  createPayment(_input: CreatePaymentInput): Promise<CreatedPayment> {
    return Promise.resolve({
      paymentIntentId: `mock_${randomBytes(12).toString('hex')}`,
      clientSecret: null,
    });
  }

  cancelPayment(_paymentIntentId: string): Promise<CancelResult> {
    return Promise.resolve('canceled');
  }
}
