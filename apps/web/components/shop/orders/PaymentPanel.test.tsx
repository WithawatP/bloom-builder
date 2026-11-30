import type { Order, PaymentQr } from '@bloom-builder/shared';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import th from '@/messages/th.json';
import { PaymentPanel } from './PaymentPanel';

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

const testQr: PaymentQr = {
  imageUrlPng: 'https://qr.stripe.com/test.png',
  imageUrlSvg: 'https://qr.stripe.com/test.svg',
  hostedInstructionsUrl: 'https://payments.stripe.com/promptpay/instructions/test_123',
  expiresAt: null,
  testMode: true,
};

const liveQr: PaymentQr = { ...testQr, testMode: false };

function makeOrder(qr: PaymentQr | null, reservationExpiresAt = inMinutes(15)): Order {
  return {
    id: 'o1',
    orderNo: 'BB-20261122-0001',
    reservationExpiresAt,
    pricing: { totalSatang: 45_000 },
    payment: { provider: 'stripe', status: 'pending', paidAt: null, qr },
  } as unknown as Order;
}

function renderPanel(order: Order, locale: 'th' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'th' ? th : en}
      timeZone="Asia/Bangkok"
    >
      <PaymentPanel order={order} />
    </NextIntlClientProvider>,
  );
}

describe('PaymentPanel (M7.1)', () => {
  it("test mode: draws a QR of the test page, not Stripe's test image, with the simulate link", () => {
    renderPanel(makeOrder(testQr), 'th');
    const qr = screen.getByRole('img', { name: th.Payment.qr.testLabel });
    expect(qr.tagName.toLowerCase()).toBe('svg');
    expect(qr).toHaveAttribute('data-qr-text', testQr.hostedInstructionsUrl);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText(th.Payment.qr.testNote)).toBeInTheDocument();
    // Two links (phone: primary, wider: secondary), both to the test page in a new tab.
    const links = screen.getAllByRole('link', { name: new RegExp(th.Payment.qr.simulate) });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute('href', testQr.hostedInstructionsUrl);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    }
    expect(links[0]!.parentElement!.className).toBe('md:hidden');
    expect(links[0]!.className).toContain('bg-ink'); // primary on phones
    expect(links[1]!.parentElement!.className).toBe('hidden md:block');
    expect(links[1]!.className).toContain('bg-cloud'); // secondary beside the QR
    expect(screen.queryByRole('button', { name: th.Payment.qr.save })).toBeNull();
    expect(screen.getByRole('timer')).toHaveTextContent(/1[45]:\d\d/);
  });

  it("live: Stripe's image and a phone-only Save QR, no simulate link", () => {
    renderPanel(makeOrder(liveQr));
    const img = screen.getByRole('img', { name: /PromptPay QR code for ฿450/ });
    expect(img).toHaveAttribute('src', liveQr.imageUrlSvg);
    const save = screen.getByRole('button', { name: en.Payment.qr.save });
    expect(save.parentElement!.className).toContain('md:hidden');
    expect(screen.queryByRole('link', { name: new RegExp(en.Payment.qr.simulate) })).toBeNull();
    expect(screen.getByText(en.Payment.qr.note)).toBeInTheDocument();
  });

  it('no QR yet: amount, timer and "preparing"', () => {
    renderPanel(makeOrder(null));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(en.Payment.qr.preparing);
    expect(screen.getByText('฿450')).toBeInTheDocument();
  });

  it('hides the QR once the reservation or the QR itself has run out', () => {
    const { unmount } = renderPanel(makeOrder(testQr, inMinutes(-1)));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('timer')).toHaveTextContent(en.Payment.timeUp);
    unmount();

    renderPanel(makeOrder({ ...liveQr, expiresAt: inMinutes(-1) }));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(en.Payment.qr.expired);
  });
});
