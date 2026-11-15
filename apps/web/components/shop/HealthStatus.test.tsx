import type { ApiError, HealthResponse } from '@bloom-builder/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import th from '@/messages/th.json';
import { HealthStatus } from './HealthStatus';

function renderWith(locale: 'th' | 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'th' ? th : en}
      timeZone="Asia/Bangkok"
    >
      <QueryClientProvider client={client}>
        <HealthStatus />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}

describe('HealthStatus', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows api and database as up with the replica set name', async () => {
    const body: HealthResponse = {
      status: 'ok',
      mongo: { status: 'up', replicaSet: 'rs0', latencyMs: 3 },
      uptimeSec: 10,
      timestamp: new Date().toISOString(),
    };
    mockFetch(200, body);

    renderWith('en');

    expect(await screen.findByText('rs0')).toBeInTheDocument();
    expect(screen.getAllByText('Up')).toHaveLength(2);
    expect(screen.getByText('3 ms')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('http://localhost:4000/health', expect.anything());
  });

  it('translates DB_UNAVAILABLE by code', async () => {
    const body: ApiError = {
      code: 'DB_UNAVAILABLE',
      message: 'MongoDB is unavailable',
      details: { mongo: { status: 'down', reason: 'connection state: disconnected' } },
    };
    mockFetch(503, body);

    renderWith('th');

    expect(await screen.findByRole('alert')).toHaveTextContent(th.Errors.DB_UNAVAILABLE);
    expect(screen.getByText(th.Health.up)).toBeInTheDocument(); // api itself answered
    expect(screen.getByText(th.Health.down)).toBeInTheDocument();
  });

  it('reports the api as unreachable on network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    renderWith('en');

    expect(await screen.findByRole('alert')).toHaveTextContent(en.Errors.NETWORK_ERROR);
    expect(screen.getByText(en.Health.unreachable)).toBeInTheDocument();
  });
});
