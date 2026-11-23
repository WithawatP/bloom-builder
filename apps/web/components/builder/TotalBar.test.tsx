import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import th from '@/messages/th.json';
import { TotalBar } from './TotalBar';

function renderBar(stemCount: number, totalSatang: number | null) {
  const onOrder = vi.fn();
  const onUnavailable = vi.fn();
  render(
    <NextIntlClientProvider locale="th" messages={th} timeZone="Asia/Bangkok">
      <TotalBar
        stemCount={stemCount}
        totalSatang={totalSatang}
        onOrder={onOrder}
        onUnavailable={onUnavailable}
      />
    </NextIntlClientProvider>,
  );
  return {
    onOrder,
    onUnavailable,
    button: screen.getByRole('button', { name: /^สั่งซื้อ ราคารวม/ }),
  };
}

describe('TotalBar', () => {
  it('empty bouquet: no count badge, aria-disabled button that does nothing', () => {
    const { onOrder, onUnavailable, button } = renderBar(0, null);
    expect(screen.queryByTestId('stem-count-badge')).toBeNull();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    // Still focusable (not the `disabled` attribute), so the reason below can be read.
    expect(button).not.toBeDisabled();
    expect(button.className).toContain('cursor-not-allowed');
    expect(button.className).not.toContain('opacity');
    fireEvent.click(button);
    expect(onOrder).not.toHaveBeenCalled();
    // Phones: the press says why (a toast in BuilderView); the reason is still the description.
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(button).toHaveAccessibleDescription(th.Builder.needStem);
  });

  it('with stems: shows the count and the total, and orders on click', () => {
    const { onOrder, onUnavailable, button } = renderBar(5, 39_000);
    expect(screen.getByTestId('stem-count-badge')).toHaveTextContent('5');
    expect(screen.getByText('฿390')).toHaveClass('tabular-nums');
    expect(button).toHaveAttribute('aria-disabled', 'false');
    expect(button).toHaveAccessibleName('สั่งซื้อ ราคารวม 390 บาท');
    fireEvent.click(button);
    expect(onOrder).toHaveBeenCalledOnce();
    expect(onUnavailable).not.toHaveBeenCalled();
  });
});
