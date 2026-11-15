'use client';

import type { HealthDownDetails, HealthResponse } from '@bloom-builder/shared';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { apiFetch, type ApiRequestError, NETWORK_ERROR } from '@/lib/api';

const REFETCH_MS = 10_000;
const KNOWN_ERROR_CODES = [
  'DB_UNAVAILABLE',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'INTERNAL_ERROR',
  NETWORK_ERROR,
] as const;
type KnownErrorCode = (typeof KNOWN_ERROR_CODES)[number];

function isKnownErrorCode(code: string): code is KnownErrorCode {
  return (KNOWN_ERROR_CODES as readonly string[]).includes(code);
}

type Tone = 'up' | 'down' | 'pending';

function Dot({ tone }: { tone: Tone }) {
  const color = tone === 'up' ? 'bg-primary' : tone === 'down' ? 'bg-destructive' : 'bg-neutral/30';
  return <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-full ${color}`} />;
}

function Row({ label, value, tone }: { label: string; value: string; tone?: Tone }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-sm text-neutral/70">{label}</dt>
      <dd className="flex items-center gap-2 text-sm font-medium">
        {tone && <Dot tone={tone} />}
        {value}
      </dd>
    </div>
  );
}

export function HealthStatus() {
  const t = useTranslations('Health');
  const tErr = useTranslations('Errors');
  const format = useFormatter();

  const { data, error, isPending, isFetching, refetch, dataUpdatedAt, errorUpdatedAt } = useQuery<
    HealthResponse,
    ApiRequestError
  >({
    queryKey: ['health'],
    queryFn: () => apiFetch<HealthResponse>('/health'),
    refetchInterval: REFETCH_MS,
    retry: false,
  });

  const apiReachable = error ? error.code !== NETWORK_ERROR : !isPending;
  const dbUp = Boolean(data) && !error;
  const checkedAt = Math.max(dataUpdatedAt, errorUpdatedAt);
  const downReason =
    error?.code === 'DB_UNAVAILABLE' ? (error.details as HealthDownDetails | undefined) : undefined;

  return (
    <section
      aria-labelledby="health-heading"
      aria-busy={isFetching}
      className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-neutral/5"
    >
      <h2 id="health-heading" className="mb-2 text-base font-semibold">
        {t('heading')}
      </h2>

      {isPending ? (
        <p className="py-2.5 text-sm text-neutral/60">{t('checking')}</p>
      ) : (
        <dl className="divide-y divide-neutral/5">
          <Row
            label={t('api')}
            value={apiReachable ? t('up') : t('unreachable')}
            tone={apiReachable ? 'up' : 'down'}
          />
          <Row
            label={t('database')}
            value={dbUp ? t('up') : t('down')}
            tone={dbUp ? 'up' : 'down'}
          />
          {data && (
            <>
              <Row label={t('replicaSet')} value={data.mongo.replicaSet ?? t('standalone')} />
              <Row label={t('latency')} value={t('latencyValue', { ms: data.mongo.latencyMs })} />
            </>
          )}
        </dl>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {tErr(isKnownErrorCode(error.code) ? error.code : 'UNKNOWN')}
          {downReason && (
            <span className="mt-1 block text-xs text-neutral/50">{downReason.mongo.reason}</span>
          )}
        </p>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs text-neutral/50">
          {checkedAt > 0 &&
            t('lastChecked', { time: format.dateTime(checkedAt, { timeStyle: 'medium' }) })}
        </span>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="min-h-11 rounded-full bg-primary px-4 text-sm font-medium text-white transition-opacity disabled:opacity-50"
        >
          {t('refresh')}
        </button>
      </div>
    </section>
  );
}
