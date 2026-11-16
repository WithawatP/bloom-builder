import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it } from 'vitest';
import th from '@/messages/th.json';
import { useBuilderStore } from '@/stores/builder-store';
import { StemCounter } from './StemCounter';

function renderCounter(variant: 'dots' | 'compact') {
  render(
    <NextIntlClientProvider locale="th" messages={th} timeZone="Asia/Bangkok">
      <StemCounter variant={variant} />
    </NextIntlClientProvider>,
  );
  return screen.getByRole('status');
}

describe('StemCounter', () => {
  beforeEach(() => {
    useBuilderStore.setState({
      stems: [0, 1, 2, 3].map((i) => ({ id: `s${i}`, flowerId: 'f', slot: i as 0 | 1 | 2 | 3 })),
    });
  });

  it('compact: "4/6" without dots, labelled "4 จาก 6 ก้าน"', () => {
    const counter = renderCounter('compact');
    expect(counter).toHaveAccessibleName('4 จาก 6 ก้าน');
    expect(counter).toHaveTextContent('4/6');
    expect(screen.queryByTestId('stem-dots')).toBeNull();
  });

  it('dots: six dots and "4 / 6 ก้าน"', () => {
    const counter = renderCounter('dots');
    expect(counter).toHaveAccessibleName('4 จาก 6 ก้าน');
    expect(counter).toHaveTextContent('4 / 6 ก้าน');
    expect(screen.getByTestId('stem-dots').children).toHaveLength(6);
  });
});
