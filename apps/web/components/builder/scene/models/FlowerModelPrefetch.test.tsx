import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWantedFlowerModels, wantFlowerModel } from '@/lib/builder/model-prefetch';
import { resetSceneDrawn, scenePartShown } from '@/lib/builder/scene-drawn';
import { FlowerModelPrefetch } from './FlowerModelPrefetch';

const preload = vi.hoisted(() => vi.fn());
vi.mock('./FlowerModel', () => ({ preloadFlowerModel: preload }));

beforeEach(() => {
  vi.useFakeTimers();
  // No requestIdleCallback in jsdom: the component falls back to a 200 ms timer.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
    setTimeout(() => cb(performance.now()), 16),
  );
});

afterEach(() => {
  resetWantedFlowerModels();
  resetSceneDrawn();
  preload.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('FlowerModelPrefetch (M5.3)', () => {
  it('fetches nothing until the real cloud and wrap are drawn, then one model at a time', () => {
    render(<FlowerModelPrefetch />);
    wantFlowerModel('rose');
    wantFlowerModel('tulip');
    act(() => void vi.advanceTimersByTime(2000));
    expect(preload).not.toHaveBeenCalled();

    scenePartShown('cloud');
    act(() => void vi.advanceTimersByTime(2000));
    expect(preload).not.toHaveBeenCalled();

    scenePartShown('wrap');
    act(() => void vi.advanceTimersByTime(40)); // the two frames
    expect(preload).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(200));
    expect(preload.mock.calls.map(([key]) => key)).toEqual(['rose']);
    act(() => void vi.advanceTimersByTime(200));
    expect(preload.mock.calls.map(([key]) => key)).toEqual(['rose', 'tulip']);
  });

  it('starts anyway after 10 s if a model never shows', () => {
    render(<FlowerModelPrefetch />);
    wantFlowerModel('lily');
    act(() => void vi.advanceTimersByTime(9_900));
    expect(preload).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(400));
    expect(preload).toHaveBeenCalledWith('lily');
  });
});
