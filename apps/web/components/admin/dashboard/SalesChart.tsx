'use client';

import type { Dashboard, Locale } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { formatShortDate } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';

// Sales per day, last 30 days: one olive line (DESIGN.md §9 chart order: olive, salmon, sky, ink),
// 2px with round joins, ~10% area wash, hairline solid grid, a crosshair + tooltip on hover/focus
// and a table view for screen readers. Hand-drawn SVG: no chart library (nothing to download).
const W = 720;
const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 56 };

/** Clean axis steps: 1, 2 or 5 × 10^n. */
function niceMax(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 100_00, step: 25_00 };
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  return { top: step * Math.ceil(max / step), step };
}

/** ฿1,200 under 10,000 baht; ฿12K above (one style per axis). */
function axisBaht(satang: number, compact: boolean): string {
  if (!compact) return formatBaht(satang);
  return `฿${Math.round(satang / 100_000)}K`;
}

export function SalesChart({ days }: { days: Dashboard['salesByDay'] }) {
  const t = useTranslations('Admin.dashboard');
  const locale = useLocale() as Locale;
  const titleId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const { top, step } = niceMax(Math.max(...days.map((d) => d.totalSatang)));
  const compact = top >= 1_000_000; // ≥ ฿10,000
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (days.length <= 1 ? 0 : (i / (days.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const points = days.map((d, i) => `${x(i)},${y(d.totalSatang)}`).join(' ');
  const area = `M${x(0)},${y(0)} L${points.replaceAll(' ', ' L')} L${x(days.length - 1)},${y(0)} Z`;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const last = days.length - 1;

  function pick(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const px = ((clientX - box.left) / box.width) * W;
    const i = Math.round(((px - PAD.left) / innerW) * last);
    setHover(Math.max(0, Math.min(last, i)));
  }

  const active = hover ?? null;
  const shown = active === null ? null : days[active]!;
  const label = (date: string) => formatShortDate(date, locale).day;

  return (
    <figure className="flex flex-col gap-2">
      <figcaption id={titleId} className="sr-only">
        {t('chartTitle')}
      </figcaption>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y"
          role="img"
          aria-labelledby={titleId}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((v) => (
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
          {[0, Math.floor(last / 2), last].map((i) => (
            <text
              key={i}
              x={x(i)}
              y={H - 8}
              textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}
              className="fill-muted text-[11px]"
            >
              {label(days[i]!.date)}
            </text>
          ))}
          <path d={area} className="fill-olive" fillOpacity={0.1} />
          <polyline
            points={points}
            fill="none"
            className="stroke-olive"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* End value: the one direct label. */}
          <circle
            cx={x(last)}
            cy={y(days[last]!.totalSatang)}
            r={4}
            className="fill-olive stroke-cloud"
            strokeWidth={2}
          />
          {shown && active !== null && (
            <g aria-hidden>
              <line
                x1={x(active)}
                x2={x(active)}
                y1={PAD.top}
                y2={PAD.top + innerH}
                className="stroke-muted"
                strokeWidth={1}
              />
              <circle
                cx={x(active)}
                cy={y(shown.totalSatang)}
                r={5}
                className="fill-olive stroke-cloud"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
        {shown && active !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 rounded-field bg-cloud px-3 py-2 text-xs shadow-sm"
            style={{
              left: `${(x(active) / W) * 100}%`,
              transform: `translateX(${active > last / 2 ? 'calc(-100% - 12px)' : '12px'})`,
            }}
          >
            <p className="text-muted">{label(shown.date)}</p>
            <p className="font-medium text-ink tabular-nums">{formatBaht(shown.totalSatang)}</p>
            <p className="text-muted tabular-nums">{t('ordersCount', { count: shown.orders })}</p>
          </div>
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
