import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_VOICES, MASTER_VOLUME, MIN_GAP_MS, playSound, resetSoundForTests } from './engine';
import { setSoundEnabled, SOUND_STORAGE_KEY, soundEnabled } from './settings';

/** A minimal Web Audio stand-in that records what was made. */
class FakeAudioContext {
  static created = 0;
  static oscillators = 0;
  static masterGain: number | null = null;
  state = 'running';
  currentTime = 0;
  destination = {};
  constructor() {
    FakeAudioContext.created += 1;
  }
  private param(value = 0) {
    return {
      value,
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    };
  }
  private node<T extends object>(extra: T) {
    return { connect: (next: unknown) => next, ...extra };
  }
  createGain() {
    const gain = this.param(1);
    const node = this.node({ gain });
    // The first gain made is the master volume.
    queueMicrotask(() => (FakeAudioContext.masterGain ??= gain.value));
    return node;
  }
  createDynamicsCompressor() {
    return this.node({ threshold: this.param(), ratio: this.param() });
  }
  createBiquadFilter() {
    return this.node({ type: 'lowpass', frequency: this.param() });
  }
  createOscillator() {
    FakeAudioContext.oscillators += 1;
    return this.node({ type: 'sine', frequency: this.param(), start: vi.fn(), stop: vi.fn() });
  }
  resume() {
    return Promise.resolve();
  }
}

beforeEach(() => {
  localStorage.clear();
  resetSoundForTests();
  setSoundEnabled(true);
  FakeAudioContext.created = 0;
  FakeAudioContext.oscillators = 0;
  FakeAudioContext.masterGain = null;
  vi.stubGlobal('AudioContext', FakeAudioContext);
  window.history.replaceState(null, '', '/th/builder');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('sound setting (M5.4)', () => {
  it('is on by default', () => {
    localStorage.clear();
    expect(soundEnabled()).toBe(true);
  });

  it('remembers "off" in localStorage, so it is still off after a reload', () => {
    setSoundEnabled(false);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe('off');
    // A reload reads storage again.
    expect(soundEnabled()).toBe(false);
    setSoundEnabled(true);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe('on');
    expect(soundEnabled()).toBe(true);
  });

  it('still works when storage throws (kept for this page)', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(soundEnabled()).toBe(true);
    expect(() => setSoundEnabled(false)).not.toThrow();
    expect(soundEnabled()).toBe(false);
    setItem.mockRestore();
    getItem.mockRestore();
  });
});

describe('playSound', () => {
  it('creates no AudioContext before the first sound, and none while sound is off', () => {
    expect(FakeAudioContext.created).toBe(0);
    setSoundEnabled(false);
    playSound('pop');
    playSound('chime');
    expect(FakeAudioContext.created).toBe(0);
  });

  it('first sound creates one context at about 30% volume; later sounds reuse it', async () => {
    playSound('pop');
    expect(FakeAudioContext.created).toBe(1);
    await Promise.resolve();
    expect(FakeAudioContext.masterGain).toBe(MASTER_VOLUME);
    vi.spyOn(performance, 'now').mockReturnValue(10_000);
    playSound('chime');
    expect(FakeAudioContext.created).toBe(1);
  });

  it('a pop and a chime are different sounds (one tone vs two notes with overtones)', () => {
    playSound('pop');
    const popTones = FakeAudioContext.oscillators;
    vi.spyOn(performance, 'now').mockReturnValue(50_000);
    playSound('chime');
    expect(popTones).toBe(1);
    expect(FakeAudioContext.oscillators - popTones).toBe(4);
  });

  it('rapid presses do not stack up (one pop per MIN_GAP_MS)', () => {
    const now = vi.spyOn(performance, 'now');
    // 20 presses in 100 ms.
    for (let i = 0; i < 20; i++) {
      now.mockReturnValue(100_000 + i * 5);
      playSound('pop');
    }
    expect(FakeAudioContext.oscillators).toBe(Math.ceil(100 / MIN_GAP_MS.pop));
  });

  it('never more than MAX_VOICES at once', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const now = vi.spyOn(performance, 'now');
    for (let i = 0; i < 10; i++) {
      now.mockReturnValue(200_000 + i * 1000);
      playSound('pop');
    }
    expect(FakeAudioContext.oscillators).toBe(MAX_VOICES);
  });

  it('is silent in the back office', () => {
    window.history.replaceState(null, '', '/th/admin/orders');
    playSound('pop');
    expect(FakeAudioContext.created).toBe(0);
  });
});
