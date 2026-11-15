// Single-flight refresh, within a tab and across tabs.
//
// The api rotates the refresh cookie on every /auth/refresh and treats a reused (already
// rotated) refresh token as theft: it revokes the session. Two concurrent refreshes that send
// the same cookie would therefore log the user out. Guarantees:
//
// 1. In one tab, concurrent callers share one in-flight request.
// 2. Across tabs, refreshes run one at a time under a Web Lock, so each one sends the cookie
//    the previous one set — never the same cookie twice.
// 3. Optimisation: the tab that refreshed broadcasts the result; a tab that was waiting for the
//    lock adopts it instead of rotating again, when it was issued after that tab started
//    waiting. (Correctness does not depend on the broadcast arriving — only on the lock.)

/** The subset of `navigator.locks` we use. */
export interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

/** The subset of `BroadcastChannel` we use. */
export interface ChannelLike {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

export interface RefreshedMessage<T> {
  type: 'refreshed';
  /** When the result was issued (ms since epoch, same clock in every tab). */
  at: number;
  result: T;
}

export function isRefreshedMessage<T>(value: unknown): value is RefreshedMessage<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'refreshed' &&
    typeof (value as { at?: unknown }).at === 'number'
  );
}

export interface RefreshCoordinatorOptions<T> {
  /** Performs the actual POST /auth/refresh. */
  refresh: () => Promise<T>;
  /** `navigator.locks`, or null where unsupported (then only guarantee 1 holds). */
  locks: LockManagerLike | null;
  /** BroadcastChannel shared by all tabs, or null. */
  channel: ChannelLike | null;
  lockName?: string;
  now?: () => number;
  /** Called when another tab publishes a fresh result (refresh or login). */
  onRemoteResult?: (result: T) => void;
}

export interface RefreshCoordinator<T> {
  /** Refreshes once, joining an in-flight refresh if there is one. */
  refresh(): Promise<T>;
  /** Shares a fresh result obtained another way (e.g. login) with the other tabs. */
  publish(result: T): void;
}

export const REFRESH_LOCK_NAME = 'bb-auth-refresh';

export function createRefreshCoordinator<T>({
  refresh,
  locks,
  channel,
  lockName = REFRESH_LOCK_NAME,
  now = Date.now,
  onRemoteResult,
}: RefreshCoordinatorOptions<T>): RefreshCoordinator<T> {
  let inflight: Promise<T> | null = null;
  let latest: { at: number; result: T } | null = null;

  channel?.addEventListener('message', (event) => {
    if (!isRefreshedMessage<T>(event.data)) return;
    if (!latest || event.data.at > latest.at)
      latest = { at: event.data.at, result: event.data.result };
    onRemoteResult?.(event.data.result);
  });

  function publish(result: T) {
    const at = now();
    latest = { at, result };
    const message: RefreshedMessage<T> = { type: 'refreshed', at, result };
    channel?.postMessage(message);
  }

  async function exclusive(startedAt: number): Promise<T> {
    const body = async () => {
      // Another tab refreshed while we waited for the lock: reuse it, don't rotate again.
      if (latest && latest.at > startedAt) return latest.result;
      const result = await refresh();
      publish(result);
      return result;
    };
    return locks ? locks.request(lockName, body) : body();
  }

  return {
    refresh() {
      if (!inflight) {
        inflight = exclusive(now()).finally(() => {
          inflight = null;
        });
      }
      return inflight;
    },
    publish,
  };
}
