import type { ConfigService } from '@nestjs/config';
import type Stripe from 'stripe';
import type { Env } from '../config/env';
import { isStripeTestKey, StripePaymentProvider, stripeQr } from './stripe-payment.provider';

const qrAction = (extra: Record<string, unknown> = {}) => ({
  type: 'promptpay_display_qr_code',
  promptpay_display_qr_code: {
    data: '00020101021230...',
    hosted_instructions_url: 'https://payments.stripe.com/promptpay/instructions/abc',
    image_url_png: 'https://qr.stripe.com/abc.png',
    image_url_svg: 'https://qr.stripe.com/abc.svg',
    ...extra,
  },
});

const intent = (fields: Partial<Record<keyof Stripe.PaymentIntent, unknown>>) =>
  ({ id: 'pi_1', status: 'requires_action', next_action: null, ...fields }) as Stripe.PaymentIntent;

const config = (key: string) => ({ get: () => key }) as unknown as ConfigService<Env, true>;

describe('stripeQr (next_action → QR)', () => {
  it('maps promptpay_display_qr_code', () => {
    expect(stripeQr(intent({ next_action: qrAction() }))).toEqual({
      imageUrlPng: 'https://qr.stripe.com/abc.png',
      imageUrlSvg: 'https://qr.stripe.com/abc.svg',
      hostedInstructionsUrl: 'https://payments.stripe.com/promptpay/instructions/abc',
      expiresAt: null,
    });
  });

  it('reads expires_at (unix seconds) when Stripe sends one', () => {
    const qr = stripeQr(intent({ next_action: qrAction({ expires_at: 1_800_000_000 }) }));
    expect(qr?.expiresAt?.toISOString()).toBe(new Date(1_800_000_000_000).toISOString());
  });

  it('is null when the intent is not waiting for a scan', () => {
    expect(stripeQr(intent({ status: 'succeeded', next_action: qrAction() }))).toBeNull();
    expect(stripeQr(intent({ status: 'requires_payment_method' }))).toBeNull();
    expect(stripeQr(intent({ next_action: { type: 'redirect_to_url' } }))).toBeNull();
  });

  it('missing image links become null', () => {
    const qr = stripeQr(
      intent({ next_action: qrAction({ image_url_png: '', image_url_svg: '' }) }),
    );
    expect(qr).toMatchObject({ imageUrlPng: null, imageUrlSvg: null });
  });
});

describe('StripePaymentProvider', () => {
  it('test mode comes from the key, never a live one', () => {
    expect(isStripeTestKey('sk_test_123')).toBe(true);
    expect(isStripeTestKey('rk_test_123')).toBe(true);
    expect(isStripeTestKey('sk_live_123')).toBe(false);
    const fake = {} as Stripe;
    expect(new StripePaymentProvider(config('sk_test_x'), fake).testMode).toBe(true);
    expect(new StripePaymentProvider(config('sk_live_x'), fake).testMode).toBe(false);
  });

  it('creates and confirms the PromptPay intent at once, returning its QR', async () => {
    const create = jest.fn().mockResolvedValue(intent({ next_action: qrAction() }));
    const stripe = { paymentIntents: { create } } as unknown as Stripe;
    const provider = new StripePaymentProvider(config('sk_test_x'), stripe);
    const created = await provider.createPayment({
      orderId: 'o1',
      orderNo: 'BB-20261130-0001',
      amountSatang: 123_400,
      email: 'a@example.com',
    });
    expect(created.paymentIntentId).toBe('pi_1');
    expect(created.qr?.hostedInstructionsUrl).toContain('/promptpay/instructions/');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 123_400,
        currency: 'thb',
        allowed_payment_method_types: ['promptpay'],
        confirm: true,
        payment_method_data: { type: 'promptpay', billing_details: { email: 'a@example.com' } },
      }),
      { idempotencyKey: 'order-o1-qr' },
    );
  });

  it('paymentQr: uses next_action as is, or confirms an unconfirmed intent again', async () => {
    const retrieve = jest.fn();
    const confirm = jest.fn().mockResolvedValue(intent({ next_action: qrAction() }));
    const stripe = { paymentIntents: { retrieve, confirm } } as unknown as Stripe;
    const provider = new StripePaymentProvider(config('sk_test_x'), stripe);

    retrieve.mockResolvedValueOnce(intent({ next_action: qrAction() }));
    expect(await provider.paymentQr('pi_1')).not.toBeNull();
    expect(confirm).not.toHaveBeenCalled();

    retrieve.mockResolvedValueOnce(
      intent({ status: 'requires_payment_method', receipt_email: 'a@example.com' }),
    );
    expect(await provider.paymentQr('pi_1')).not.toBeNull();
    expect(confirm).toHaveBeenCalledWith('pi_1', {
      payment_method_data: { type: 'promptpay', billing_details: { email: 'a@example.com' } },
    });

    // Paid or cancelled meanwhile: no QR, nothing confirmed.
    confirm.mockClear();
    retrieve.mockResolvedValueOnce(intent({ status: 'succeeded' }));
    expect(await provider.paymentQr('pi_1')).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  });
});
