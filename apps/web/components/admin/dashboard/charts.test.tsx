import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import th from '@/messages/th.json';
import { niceScale, ticksOf, xLabelIndexes } from './chart-utils';
import { OrdersChart } from './OrdersChart';
import { SalesChart } from './SalesChart';

const week = [
  { date: '2026-11-19', totalSatang: 0, orders: 0 },
  { date: '2026-11-20', totalSatang: 45_000, orders: 1 },
  { date: '2026-11-21', totalSatang: 90_000, orders: 2 },
  { date: '2026-11-22', totalSatang: 0, orders: 0 },
  { date: '2026-11-23', totalSatang: 135_050, orders: 3 },
  { date: '2026-11-24', totalSatang: 45_000, orders: 1 },
  { date: '2026-11-25', totalSatang: 90_000, orders: 2 },
];

function wrap(node: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="th" messages={th} timeZone="Asia/Bangkok">
      {node}
    </NextIntlClientProvider>,
  );
}

describe('dashboard charts (M5.4)', () => {
  it('axis steps are clean and counts never go fractional', () => {
    expect(niceScale(135_050, 10_000)).toEqual({ top: 150_000, step: 50_000 });
    expect(ticksOf(niceScale(3, 4, 1))).toEqual([0, 1, 2, 3]);
    expect(niceScale(0, 4, 1)).toEqual({ top: 4, step: 1 });
  });

  it('labels every day of a week when there is room, three days of a month', () => {
    expect(xLabelIndexes(7, 600)).toHaveLength(7);
    expect(xLabelIndexes(7, 280)).toEqual([0, 3, 6]);
    expect(xLabelIndexes(30, 900)).toEqual([0, 14, 29]);
  });

  it('sales: a line plus a table of every day for screen readers', () => {
    wrap(<SalesChart days={week} />);
    const figure = screen.getByTestId('sales-chart');
    const rows = within(figure).getAllByRole('row');
    expect(rows).toHaveLength(week.length + 1);
    expect(within(figure).getByText('฿1,350.50')).toBeInTheDocument();
  });

  it('orders: one olive column per day with sales, growing from the base', () => {
    const { container } = wrap(<OrdersChart days={week} />);
    const columns = container.querySelectorAll('path.animate-bar-grow');
    expect(columns).toHaveLength(week.length);
    // Days without orders draw no column.
    expect([...columns].filter((c) => c.getAttribute('d') === '')).toHaveLength(2);
    expect(columns[0]!.getAttribute('class')).toContain('fill-olive');
  });
});
