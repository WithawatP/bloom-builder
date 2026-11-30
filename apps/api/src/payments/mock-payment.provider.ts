import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  CancelResult,
  CreatedPayment,
  CreatePaymentInput,
  PaymentProvider,
  ProviderQr,
} from './payment-provider';

/** The mock's stand-in for Stripe's hosted instructions page (MockPaymentsController). */
export const mockScanPath = (paymentId: string) => `/payments/mock/${paymentId}/scan`;

export const MOCK_PAYMENT_ID = /^mock_[a-f\d]{24}$/;

/** The QR of a mock payment: no image, only the test page (the web draws the QR itself). */
export function mockQr(paymentId: string): ProviderQr {
  return {
    imageUrlPng: null,
    imageUrlSvg: null,
    hostedInstructionsUrl: mockScanPath(paymentId),
    expiresAt: null,
  };
}

/**
 * PAYMENT_PROVIDER=mock (development and tests only): no money moves. The order page shows the
 * same test-mode QR as Stripe's test mode (M7.1); its link opens the api's test page, whose buttons
 * settle the payment through the same handler as the Stripe webhook.
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const;
  readonly testMode = true;

  createPayment(_input: CreatePaymentInput): Promise<CreatedPayment> {
    const paymentIntentId = `mock_${randomBytes(12).toString('hex')}`;
    return Promise.resolve({ paymentIntentId, qr: mockQr(paymentIntentId) });
  }

  paymentQr(paymentIntentId: string): Promise<ProviderQr | null> {
    return Promise.resolve(MOCK_PAYMENT_ID.test(paymentIntentId) ? mockQr(paymentIntentId) : null);
  }

  cancelPayment(_paymentIntentId: string): Promise<CancelResult> {
    return Promise.resolve('canceled');
  }
}
