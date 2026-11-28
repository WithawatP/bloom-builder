'use client';

import type { Dashboard, Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { formatShortDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { niceScale, ticksOf, useChartWidth, xLabelIndexes } from './chart-utils';

// Sales per day (7 or 30 days, M5.4): one olive line (DESIGN.md §9 — the first chart colour; the
// only one that passes the chart contrast check on cloud), 2px with round joins, ~10% area wash,
// hairline solid grid, an end dot as the one direct label, a crosshair + tooltip on hover / tap
// and a table view for screen readers. The line draws left to right and the wash fades in
// (`chart` token, globals.css `animate-chart-*`); reduced motion shows it at once. Hand-drawn SVG
// in real pixels, so axis text stays 11px at any width — no chart library.
const H = 200;
const PAD = { top: 16, right: 16, bottom: 28, left: 56 };

/** ฿1,200 under 10,000 baht; ฿12K above (one style per axis). */
function axisBaht(satang: number, compact: boolean): string {
  if (!compact) return formatBaht(satang);
  return `฿${Math.round(satang / 100_000)}K`;
}

export type DailyFigures = Dashboard['salesByDay'];

export function SalesChart({ days }: { days: DailyFigures }) {
  const t = useTranslations('Admin.dashboard');
  const locale = useLocale() as Locale;
  const titleId = useId();
  const { ref, width: W } = useChartWidth();
  const [hover, setHover] = useState<number | null>(null);

  const scale = niceScale(Math.max(...days.map((d) => d.totalSatang)), 100_00);
  const compact = scale.top >= 1_000_000; // ≥ ฿10,000
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const last = days.length - 1;
  const x = (i: number) => PAD.left + (last <= 0 ? innerW / 2 : (i / last) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / scale.top) * innerH;
  const line = days.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d.totalSatang)}`).join(' ');
  const area = `${line} L${x(last)},${y(0)} L${x(0)},${y(0)} Z`;
  const label = (date: string) => formatShortDate(date, locale).day;

  function pick(clientX: number, box: DOMRect) {
    const i = Math.round(((clientX - box.left - PAD.left) / innerW) * last);
    setHover(Math.max(0, Math.min(last, i)));
  }

  const shown = hover === null ? null : days[hover]!;
  // A new range draws again (the key restarts the CSS animations).
  const drawKey = `${days.length}-${days[0]?.date}`;

  return (
    <figure className="flex flex-col gap-2" data-testid="sales-chart">
      <figcaption id={titleId} className="sr-only">
        {t('chartTitle')}
      </figcaption>
      <div ref={ref} className="relative">
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto max-w-full touch-pan-y"
          role="img"
          aria-labelledby={titleId}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setHover(null)}
        >
          {ticksOf(scale).map((v) => (
            <g key={v}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(v)}
                y2={y(v)}
                className="stroke-line"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y(v)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted text-[11px] tabular-nums"
              >
                {axisBaht(v, compact)}
              </text>
            </g>
          ))}
          {xLabelIndexes(days.length, innerW).map((i) => (
            <text
              key={i}
              x={x(i)}
              y={H - 8}
              // The first and last dates sit on the plot's edges: anchor them inward.
              textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}
              className="fill-muted text-[11px]"
            >
              {label(days[i]!.date)}
            </text>
          ))}
          <g key={drawKey}>
            <path d={area} className="animate-chart-fade fill-olive" fillOpacity={0.1} />
            <path
              d={line}
              pathLength={1}
              fill="none"
              className="animate-chart-draw stroke-olive"
              strokeDasharray={1}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {/* End value: the one direct label. */}
            <circle
              cx={x(last)}
              cy={y(days[last]!.totalSatang)}
              r={4}
              className="animate-chart-fade fill-olive stroke-cloud"
              strokeWidth={2}
            />
          </g>
          {shown && hover !== null && (
            <g aria-hidden>
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={PAD.top + innerH}
                className="stroke-muted"
                strokeWidth={1}
              />
              <circle
                cx={x(hover)}
                cy={y(shown.totalSatang)}
                r={5}
                className="fill-olive stroke-cloud"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
        {shown && hover !== null && (
          <ChartTooltip
            left={x(hover)}
            flip={hover > last / 2}
            title={label(shown.date)}
            value={formatBaht(shown.totalSatang)}
            detail={t('ordersCount', { count: shown.orders })}
          />
        )}
      </div>
      <table className="sr-only">
        <caption>{t('chartTitle')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('date')}</th>
            <th scope="col">{t('salesCol')}</th>
            <th scope="col">{t('ordersCol')}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <td>{label(d.date)}</td>
              <td>{formatBaht(d.totalSatang)}</td>
              <td>{d.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Hover card beside the crosshair / bar: flips to the left on the right half. */
export function ChartTooltip({
  left,
  flip,
  title,
  value,
  detail,
}: {
  left: number;
  flip: boolean;
  title: string;
  value: string;
  detail?: string;
}) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-0 rounded-field bg-cloud px-3 py-2 text-xs whitespace-nowrap shadow-sm"
      style={{
        left,
        transform: `translateX(${flip ? 'calc(-100% - 12px)' : '12px'})`,
      }}
    >
      <p className="text-muted">{title}</p>
      <p className="font-medium text-ink tabular-nums">{value}</p>
      {detail && <p className="text-muted tabular-nums">{detail}</p>}
    </div>
  );
}
