import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BOUQUET_STORAGE_KEY, useBouquetRestored, useBuilderStore } from './builder-store';

describe('useBouquetRestored (#5)', () => {
  it('restores the bouquet kept in sessionStorage, and a second user sees it restored at once', async () => {
    sessionStorage.setItem(
      BOUQUET_STORAGE_KEY,
      JSON.stringify({
        state: { stems: [{ id: 's0', flowerId: 'f1', slot: 0 }], paperId: 'p', ribbonId: 'r' },
        version: 0,
      }),
    );
    const first = renderHook(() => useBouquetRestored());
    await waitFor(() => expect(first.result.current).toBe(true));
    expect(useBuilderStore.getState().stems).toHaveLength(1);

    // A component mounting later (or again, after a dev-server refresh) does not wait for a
    // promise of its own: the store says it is restored.
    const second = renderHook(() => useBouquetRestored());
    expect(second.result.current).toBe(true);
  });
});
