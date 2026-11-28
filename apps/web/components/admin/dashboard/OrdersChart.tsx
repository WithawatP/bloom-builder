'use client';

import { type Locale, themeMotion } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { formatShortDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { niceScale, ticksOf, useChartWidth, xLabelIndexes } from './chart-utils';
import { ChartTooltip, type DailyFigures } from './SalesChart';

// Paid orders per day (7 or 30 days, M5.4): olive columns (one series; olive is the chart colour
// that passes the contrast check on cloud), at most 24px wide with a 4px round top and a square
// base, a hairline grid, a tooltip per column on hover / tap and a table view. The columns grow
// from the base one after another (`chart` token, 12ms apart); reduced motion shows them at once.
const H = 180;
const PAD = { top: 16, right: 16, bottom: 28, left: 40 };
const MAX_BAR = 24;
const GAP = 2;
const RADIUS = 4;

/** A column with a rounded top and a square base. */
function columnPath(x: number, top: number, width: number, base: number): string {
  const h = base - top;
  if (h <= 0) return '';
  const r = Math.min(RADIUS, width / 2, h);
  return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${base} Z`;
}

export function OrdersChart({ days }: { days: DailyFigures }) {
  const t = useTranslations('Admin.dashboard');
  const locale = useLocale() as Locale;
  const titleId = useId();
  const { ref, width: W } = useChartWidth();
  const [hover, setHover] = useState<number | null>(null);

  const scale = niceScale(Math.max(...days.map((d) => d.orders)), 4, 1);
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const band = innerW / days.length;
  const barW = Math.max(2, Math.min(MAX_BAR, band - GAP));
  const centre = (i: number) => PAD.left + band * (i + 0.5);
  const y = (v: number) => PAD.top + innerH - (v / scale.top) * innerH;
  const base = y(0);
  const label = (date: string) => formatShortDate(date, locale).day;
  const last = days.length - 1;
  const shown = hover === null ? null : days[hover]!;
  const drawKey = `${days.length}-${days[0]?.date}`;

  return (
    <figure className="flex flex-col gap-2" data-testid="orders-chart">
      <figcaption id={titleId} className="sr-only">
        {t('ordersChartTitle')}
      </figcaption>
      <div ref={ref} className="relative">
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto max-w-full touch-pan-y"
          role="img"
          aria-labelledby={titleId}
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
                {v}
              </text>
            </g>
          ))}
          {xLabelIndexes(days.length, innerW).map((i) => (
            <text
              key={i}
              x={centre(i)}
              y={H - 8}
              textAnchor="middle"
              className="fill-muted text-[11px]"
            >
              {label(days[i]!.date)}
            </text>
          ))}
          <g key={drawKey}>
            {days.map((d, i) => (
              <path
                key={d.date}
                d={columnPath(centre(i) - barW / 2, y(d.orders), barW, base)}
                className="animate-bar-grow fill-olive [transform-box:fill-box] [transform-origin:bottom]"
                style={{ animationDelay: `${i * themeMotion.chartStaggerMs}ms` }}
                fillOpacity={hover === null || hover === i ? 1 : 0.55}
              />
            ))}
          </g>
          {/* Hit areas: the whole column band, taller than the mark. */}
          {days.map((d, i) => (
            <rect
              key={d.date}
              x={PAD.left + band * i}
              y={PAD.top}
              width={band}
              height={innerH}
              fill="transparent"
              onPointerEnter={() => setHover(i)}
              onPointerDown={() => setHover(i)}
            />
          ))}
        </svg>
        {shown && hover !== null && (
          <ChartTooltip
            left={centre(hover)}
            flip={hover > last / 2}
            title={label(shown.date)}
            value={t('ordersCount', { count: shown.orders })}
            detail={formatBaht(shown.totalSatang)}
          />
        )}
      </div>
      <table className="sr-only">
        <caption>{t('ordersChartTitle')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('date')}</th>
            <th scope="col">{t('ordersCol')}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <td>{label(d.date)}</td>
              <td>{d.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
