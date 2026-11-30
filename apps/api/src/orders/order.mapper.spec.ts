import { mockQr } from '../payments/mock-payment.provider';
import type { ProviderQr } from '../payments/payment-provider';
import { toPaymentQr } from './order.mapper';

const now = new Date('2026-11-30T10:00:00Z');
const later = new Date('2026-11-30T10:10:00Z');
const earlier = new Date('2026-11-30T09:59:00Z');
const ctx = { testMode: true, origin: 'http://192.168.1.20:4000', now };
const pending = { status: 'pending_payment' as const, reservationExpiresAt: later };

const stripe: ProviderQr = {
  imageUrlPng: 'https://qr.stripe.com/a.png',
  imageUrlSvg: 'https://qr.stripe.com/a.svg',
  hostedInstructionsUrl: 'https://payments.stripe.com/promptpay/instructions/a',
  expiresAt: later,
};

describe('toPaymentQr (order → payment.qr)', () => {
  it('passes Stripe links through with the provider mode', () => {
    expect(toPaymentQr(pending, stripe, { ...ctx, testMode: false })).toEqual({
      imageUrlPng: 'https://qr.stripe.com/a.png',
      imageUrlSvg: 'https://qr.stripe.com/a.svg',
      hostedInstructionsUrl: 'https://payments.stripe.com/promptpay/instructions/a',
      expiresAt: later.toISOString(),
      testMode: false,
    });
  });

  it("resolves the mock's test page against the request origin", () => {
    const id = `mock_${'a'.repeat(24)}`;
    expect(toPaymentQr(pending, mockQr(id), ctx)).toEqual({
      imageUrlPng: null,
      imageUrlSvg: null,
      hostedInstructionsUrl: `http://192.168.1.20:4000/payments/mock/${id}/scan`,
      expiresAt: null,
      testMode: true,
    });
  });

  it('is null unless the order is waiting, its reservation runs and the QR is fresh', () => {
    expect(toPaymentQr(pending, null, ctx)).toBeNull();
    expect(toPaymentQr(pending, undefined, ctx)).toBeNull();
    expect(toPaymentQr({ ...pending, status: 'paid' }, stripe, ctx)).toBeNull();
    expect(toPaymentQr({ ...pending, status: 'expired' }, stripe, ctx)).toBeNull();
    expect(toPaymentQr({ ...pending, reservationExpiresAt: now }, stripe, ctx)).toBeNull();
    expect(toPaymentQr(pending, { ...stripe, expiresAt: earlier }, ctx)).toBeNull();
  });
});
