import type { Order } from '@bloom-builder/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingPayment } from '@/lib/checkout/session';
import en from '@/messages/en.json';
import th from '@/messages/th.json';
import { PaymentPanel } from './PaymentPanel';

const loadStripeJs = vi.hoisted(() => vi.fn());
vi.mock('@/lib/checkout/stripe', () => ({ loadStripeJs }));

const order = {
  id: 'o1',
  orderNo: 'BB-20261122-0001',
  reservationExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  pricing: { totalSatang: 45_000 },
} as unknown as Order;

const stripePayment = {
  orderId: 'o1',
  provider: 'stripe',
  clientSecret: 'pi_1_secret_2',
  mockPaymentId: null,
} as PendingPayment;

function renderPanel(payment: PendingPayment, locale: 'th' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'th' ? th : en}
      timeZone="Asia/Bangkok"
    >
      <QueryClientProvider client={new QueryClient()}>
        <PaymentPanel order={order} payment={payment} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  loadStripeJs.mockReset();
});

describe('PaymentPanel and Stripe.js', () => {
  it('a mock-provider order never loads Stripe.js', () => {
    renderPanel({
      orderId: 'o1',
      provider: 'mock',
      clientSecret: null,
      mockPaymentId: 'mock_1',
    } as PendingPayment);
    expect(screen.getByRole('button', { name: en.Payment.mock.succeed })).toBeInTheDocument();
    expect(loadStripeJs).not.toHaveBeenCalled();
  });

  it('a Stripe order loads Stripe.js, then the pay button works', async () => {
    loadStripeJs.mockResolvedValue({ confirmPromptPayPayment: vi.fn() });
    renderPanel(stripePayment);
    const pay = screen.getByRole('button', { name: en.Payment.stripe.pay });
    expect(pay).toBeDisabled();
    await waitFor(() => expect(pay).toBeEnabled());
    expect(loadStripeJs).toHaveBeenCalledTimes(1);
  });

  it('a failed load shows a translated error with a retry, and nothing on the console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    loadStripeJs
      .mockRejectedValueOnce(new Error('Failed to load Stripe.js'))
      .mockResolvedValueOnce({ confirmPromptPayPayment: vi.fn() });
    renderPanel(stripePayment, 'th');
    expect(await screen.findByRole('alert')).toHaveTextContent(th.Payment.stripe.loadFailed);
    expect(screen.queryByRole('button', { name: th.Payment.stripe.pay })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: th.Payment.stripe.reload }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: th.Payment.stripe.pay })).toBeEnabled(),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(loadStripeJs).toHaveBeenCalledTimes(2);
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
    consoleError.mockRestore();
    consoleWarn.mockRestore();
  });
});
