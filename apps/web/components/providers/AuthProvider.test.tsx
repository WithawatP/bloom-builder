import type { UserProfile } from '@bloom-builder/shared';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/lib/auth/session-store';
import { AuthProvider } from './AuthProvider';

vi.mock('@/lib/auth/session', () => ({ restoreSession: () => Promise.resolve() }));

function user(id: string): UserProfile {
  return { id, email: `${id}@example.com`, name: id, role: 'customer' } as UserProfile;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function Shown({ queryFn }: { queryFn: () => Promise<string> }) {
  const { data, isPending } = useQuery({ queryKey: ['thing'], queryFn });
  return <p>{isPending ? 'loading' : data}</p>;
}

function setup(queryFn: () => Promise<string>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Shown queryFn={queryFn} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return client;
}

afterEach(() => sessionStore.reset());

describe('AuthProvider and cached queries', () => {
  it('a request in flight when the restored session arrives still lands (builder reload)', async () => {
    const answer = deferred<string>();
    setup(() => answer.promise);
    expect(screen.getByText('loading')).toBeTruthy();

    act(() => sessionStore.setSession('token', user('a')));
    await act(async () => answer.resolve('catalog'));

    expect(await screen.findByText('catalog')).toBeTruthy();
  });

  it('another user signing in drops the previous data and fetches again for the page on screen', async () => {
    act(() => sessionStore.setSession('token-a', user('a')));
    let who = 'a';
    const client = setup(() => Promise.resolve(`data of ${who}`));
    expect(await screen.findByText('data of a')).toBeTruthy();

    who = 'b';
    act(() => sessionStore.setSession('token-b', user('b')));
    expect(await screen.findByText('data of b')).toBeTruthy();
    expect(client.getQueryData(['thing'])).toBe('data of b');
  });

  it('signing out while the page is fetching does not leave it loading', async () => {
    act(() => sessionStore.setSession('token-a', user('a')));
    const first = deferred<string>();
    let calls = 0;
    setup(() => (++calls === 1 ? first.promise : Promise.resolve('public data')));

    act(() => sessionStore.setAnonymous());
    await act(async () => first.resolve('data of a'));

    expect(await screen.findByText('public data')).toBeTruthy();
  });
});
