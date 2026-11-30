import { mockQr } from '../../src/payments/mock-payment.provider';
import type {
  CancelResult,
  PaymentProvider,
  ProviderQr,
} from '../../src/payments/payment-provider';

/** What the fake Stripe gives for `pi_test_<n>`: hosted page + images, like next_action. */
export const fakeStripeQr = (id: string): ProviderQr => ({
  imageUrlPng: `https://qr.stripe.com/${id}.png`,
  imageUrlSvg: `https://qr.stripe.com/${id}.svg`,
  hostedInstructionsUrl: `https://payments.stripe.com/promptpay/instructions/${id}`,
  expiresAt: null,
});

/** Switchable stand-in for Stripe/mock: no network, records cancellations. */
export class FakeProvider implements PaymentProvider {
  name: 'mock' | 'stripe' = 'mock';
  testMode = true;
  failNext = false;
  /** Stripe: the next checkout gets no QR in its answer (like a PaymentIntent left unconfirmed). */
  noQrAtCreate = false;
  /** Stripe: paymentQr() fails (Stripe down) while set. */
  qrFails = false;
  /** Calls to paymentQr(), by payment id. */
  qrCalls: string[] = [];
  cancelResult: CancelResult = 'canceled';
  cancelled: string[] = [];
  /** Payments created so far; the latest Stripe one is `pi_test_${created}`. */
  created = 0;

  createPayment() {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('provider down'));
    }
    this.created += 1;
    return Promise.resolve(this.name === 'mock' ? this.mockPayment() : this.stripePayment());
  }

  private mockPayment() {
    const paymentIntentId = `mock_${this.created.toString(16).padStart(24, '0')}`;
    return { paymentIntentId, qr: mockQr(paymentIntentId) };
  }

  private stripePayment() {
    const paymentIntentId = `pi_test_${this.created}`;
    const qr = this.noQrAtCreate ? null : fakeStripeQr(paymentIntentId);
    this.noQrAtCreate = false;
    return { paymentIntentId, qr };
  }

  paymentQr(id: string) {
    this.qrCalls.push(id);
    if (this.qrFails) return Promise.reject(new Error('stripe down'));
    return Promise.resolve(id.startsWith('mock_') ? mockQr(id) : fakeStripeQr(id));
  }

  cancelPayment(id: string) {
    this.cancelled.push(id);
    return Promise.resolve(this.cancelResult);
  }
}

/** A minimal PNG: signature + IHDR with the given size (the api only reads the header). */
export function png(width = 800, height = 800): string {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf.writeUInt8(8, 24);
  buf.writeUInt8(6, 25);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

export const bangkokAddress = {
  label: 'บ้าน',
  recipientName: 'สมชาย ใจดี',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok',
  postcode: '10110',
};
