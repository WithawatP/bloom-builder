import { describe, expect, it, vi } from 'vitest';
import {
  type ChannelLike,
  createRefreshCoordinator,
  type LockManagerLike,
} from './refresh-coordinator';

/** FIFO mutex standing in for navigator.locks (one browser profile = one lock manager). */
function fakeLocks(): LockManagerLike {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    request<T>(_name: string, callback: () => Promise<T>) {
      const run = tail.then(callback);
      tail = run.catch(() => undefined);
      return run;
    },
  };
}

/** BroadcastChannel bus; like the real one, a channel never receives its own messages. */
function fakeBus(delivery: 'async' | 'never' = 'async') {
  const channels: Array<{ listeners: Array<(e: MessageEvent) => void> }> = [];
  return function channel(): ChannelLike {
    const self = { listeners: [] as Array<(e: MessageEvent) => void> };
    channels.push(self);
    return {
      postMessage(data) {
        if (delivery === 'never') return;
        for (const other of channels) {
          if (other === self) continue;
          queueMicrotask(() => other.listeners.forEach((l) => l({ data } as MessageEvent)));
        }
      },
      addEventListener(_type, listener) {
        self.listeners.push(listener);
      },
    };
  };
}

/**
 * The api's refresh endpoint as seen by one browser: a shared cookie jar, rotation on every
 * call, and session revocation when an already-rotated cookie is sent again.
 */
function fakeServer() {
  let cookie = 'r0';
  let issued = 0;
  const used = new Set<string>();
  let active = 0;
  const stats = { calls: 0, maxConcurrent: 0, reused: false };
  async function refresh() {
    stats.calls++;
    active++;
    stats.maxConcurrent = Math.max(stats.maxConcurrent, active);
    const sent = cookie; // the browser attaches the cookie when the request starts
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    if (used.has(sent)) {
      stats.reused = true;
      throw new Error('AUTH_REFRESH_INVALID (reuse → session revoked)');
    }
    used.add(sent);
    issued++;
    cookie = `r${issued}`;
    return { accessToken: `a${issued}` };
  }
  return { refresh, stats };
}

function clock() {
  let t = 0;
  return () => ++t;
}

describe('createRefreshCoordinator', () => {
  it('shares one request between concurrent callers in a tab', async () => {
    const server = fakeServer();
    const tab = createRefreshCoordinator({
      refresh: server.refresh,
      locks: fakeLocks(),
      channel: null,
    });

    const results = await Promise.all([tab.refresh(), tab.refresh(), tab.refresh()]);

    expect(server.stats.calls).toBe(1);
    expect(results.map((r) => r.accessToken)).toEqual(['a1', 'a1', 'a1']);
  });

  it('starts a new refresh once the previous one has settled', async () => {
    const server = fakeServer();
    const tab = createRefreshCoordinator({
      refresh: server.refresh,
      locks: fakeLocks(),
      channel: null,
    });

    await tab.refresh();
    const second = await tab.refresh();

    expect(server.stats.calls).toBe(2);
    expect(second.accessToken).toBe('a2');
    expect(server.stats.reused).toBe(false);
  });

  it('never sends the same refresh cookie twice from two tabs, even without broadcasts', async () => {
    const server = fakeServer();
    const locks = fakeLocks();
    const bus = fakeBus('never');
    const now = clock();
    const tabA = createRefreshCoordinator({ refresh: server.refresh, locks, channel: bus(), now });
    const tabB = createRefreshCoordinator({ refresh: server.refresh, locks, channel: bus(), now });

    const [a, b] = await Promise.all([tabA.refresh(), tabB.refresh()]);

    expect(server.stats.reused).toBe(false);
    expect(server.stats.maxConcurrent).toBe(1);
    expect([a.accessToken, b.accessToken]).toEqual(['a1', 'a2']);
  });

  it('lets a tab waiting for the lock adopt the result another tab broadcast', async () => {
    const server = fakeServer();
    const locks = fakeLocks();
    const bus = fakeBus('async');
    const now = clock();
    const tabA = createRefreshCoordinator({ refresh: server.refresh, locks, channel: bus(), now });
    const tabB = createRefreshCoordinator({ refresh: server.refresh, locks, channel: bus(), now });

    const [a, b] = await Promise.all([tabA.refresh(), tabB.refresh()]);

    expect(server.stats.calls).toBe(1);
    expect(a.accessToken).toBe('a1');
    expect(b.accessToken).toBe('a1');
  });

  it('does not reuse a result issued before the refresh started', async () => {
    const server = fakeServer();
    const bus = fakeBus('async');
    const now = clock();
    const tabA = createRefreshCoordinator({
      refresh: server.refresh,
      locks: fakeLocks(),
      channel: bus(),
      now,
    });
    const tabB = createRefreshCoordinator({
      refresh: server.refresh,
      locks: fakeLocks(),
      channel: bus(),
      now,
    });

    tabA.publish({ accessToken: 'old' });
    await Promise.resolve(); // let the broadcast land in tab B
    const result = await tabB.refresh(); // e.g. B got a 401 with the old token

    expect(server.stats.calls).toBe(1);
    expect(result.accessToken).toBe('a1');
  });

  it('rejects every waiter when the refresh fails, then retries on the next call', async () => {
    const refresh = vi
      .fn<() => Promise<{ accessToken: string }>>()
      .mockRejectedValueOnce(new Error('AUTH_REFRESH_INVALID'))
      .mockResolvedValueOnce({ accessToken: 'a1' });
    const tab = createRefreshCoordinator({ refresh, locks: fakeLocks(), channel: null });

    const outcomes = await Promise.allSettled([tab.refresh(), tab.refresh()]);
    expect(outcomes.map((o) => o.status)).toEqual(['rejected', 'rejected']);
    expect(refresh).toHaveBeenCalledTimes(1);

    await expect(tab.refresh()).resolves.toEqual({ accessToken: 'a1' });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('reports results published by other tabs (refresh or login)', async () => {
    const bus = fakeBus('async');
    const onRemoteResult = vi.fn();
    const tabA = createRefreshCoordinator({ refresh: vi.fn(), locks: null, channel: bus() });
    createRefreshCoordinator({ refresh: vi.fn(), locks: null, channel: bus(), onRemoteResult });

    tabA.publish({ accessToken: 'from-login' });
    await Promise.resolve();

    expect(onRemoteResult).toHaveBeenCalledWith({ accessToken: 'from-login' });
  });
});
