import type { CancelResult, PaymentProvider } from '../../src/payments/payment-provider';

/** Switchable stand-in for Stripe/mock: no network, records cancellations. */
export class FakeProvider implements PaymentProvider {
  name: 'mock' | 'stripe' = 'mock';
  failNext = false;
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
    return Promise.resolve(
      this.name === 'mock'
        ? {
            paymentIntentId: `mock_${this.created.toString(16).padStart(24, '0')}`,
            clientSecret: null,
          }
        : {
            paymentIntentId: `pi_test_${this.created}`,
            clientSecret: `pi_test_${this.created}_secret_x`,
          },
    );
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
