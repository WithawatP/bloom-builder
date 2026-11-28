import { afterEach, describe, expect, it, vi } from 'vitest';
import { onWantedFlowerModel, resetWantedFlowerModels, wantFlowerModel } from './model-prefetch';

afterEach(() => resetWantedFlowerModels());

describe('flower model prefetch requests', () => {
  it('hands the scene what cards asked for before it subscribed, then each new key once', () => {
    wantFlowerModel('rose_red');
    wantFlowerModel('daisy');
    wantFlowerModel('rose_red');
    const seen = vi.fn();
    onWantedFlowerModel(seen);
    expect(seen.mock.calls.map(([key]) => key)).toEqual(['rose_red', 'daisy']);
    wantFlowerModel('lily');
    wantFlowerModel('daisy');
    expect(seen.mock.calls.map(([key]) => key)).toEqual(['rose_red', 'daisy', 'lily']);
  });

  it('stops after unsubscribing (keys asked for later still wait for the next scene)', () => {
    const first = vi.fn();
    const stop = onWantedFlowerModel(first);
    stop();
    wantFlowerModel('peony');
    expect(first).not.toHaveBeenCalled();
    const next = vi.fn();
    onWantedFlowerModel(next);
    expect(next).toHaveBeenCalledWith('peony');
  });
});
