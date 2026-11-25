import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activeVariant,
  DEFAULT_VARIANT,
  INPUT_VOLUME,
  MAX_VOICES,
  MASTER_VOLUME,
  OUTPUT_GAIN,
  MIN_GAP_MS,
  playSound,
  previewSound,
  resetSoundForTests,
  SOUND_EVENT,
  SOUND_VARIANTS,
  type SoundEventDetail,
  type SoundName,
  setVariantOverride,
  VARIANT_OVERRIDE_KEY,
} from './engine';
import { setSoundEnabled, SOUND_STORAGE_KEY, soundEnabled } from './settings';

/** A minimal Web Audio stand-in that records what was made. */
class FakeAudioContext {
  static created = 0;
  static oscillators = 0;
  /** Every gain node's value, in the order they were made. */
  static gains: number[] = [];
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
    // Read once the caller has set it.
    queueMicrotask(() => FakeAudioContext.gains.push(gain.value));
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
  FakeAudioContext.gains = [];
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

  it('first sound creates one context at about 42% volume; later sounds reuse it', async () => {
    playSound('pop');
    expect(FakeAudioContext.created).toBe(1);
    await Promise.resolve();
    // 30% into the limiter, then +3 dB after it (M5.4 polish): every sound up by the same amount.
    expect(FakeAudioContext.gains.slice(0, 2)).toEqual([INPUT_VOLUME, OUTPUT_GAIN]);
    expect(INPUT_VOLUME).toBe(0.3);
    expect(20 * Math.log10(OUTPUT_GAIN)).toBeCloseTo(3, 5);
    expect(MASTER_VOLUME).toBeCloseTo(0.42, 2);
    vi.spyOn(performance, 'now').mockReturnValue(10_000);
    playSound('chime');
    expect(FakeAudioContext.created).toBe(1);
  });

  it('plays the DEFAULT_VARIANT of each sound and tells the page which one', () => {
    const played: SoundEventDetail[] = [];
    const listen = (e: Event) => played.push((e as CustomEvent<SoundEventDetail>).detail);
    window.addEventListener(SOUND_EVENT, listen);
    const now = vi.spyOn(performance, 'now');
    (['pop', 'chime', 'celebrate'] as const).forEach((name, i) => {
      now.mockReturnValue(50_000 + i * 5_000);
      playSound(name);
    });
    window.removeEventListener(SOUND_EVENT, listen);
    expect(played).toEqual([
      { name: 'pop', variant: DEFAULT_VARIANT.pop },
      { name: 'chime', variant: DEFAULT_VARIANT.chime },
      { name: 'celebrate', variant: DEFAULT_VARIANT.celebrate },
    ]);
  });

  it('the click is the bubble and celebrations are the music box (M5.4 polish)', () => {
    expect(DEFAULT_VARIANT.pop).toBe('bubble');
    expect(DEFAULT_VARIANT.celebrate).toBe('music-box');
  });

  it('every default is a real variant, and every variant makes sound', () => {
    for (const name of Object.keys(SOUND_VARIANTS) as SoundName[]) {
      expect(Object.keys(SOUND_VARIANTS[name])).toContain(DEFAULT_VARIANT[name]);
      for (const variant of Object.keys(SOUND_VARIANTS[name])) {
        resetSoundForTests();
        const before = FakeAudioContext.oscillators;
        previewSound(name, variant);
        expect(FakeAudioContext.oscillators, `${name}/${variant}`).toBeGreaterThan(before);
      }
    }
  });

  it('the /dev/sounds override is ignored outside development', () => {
    setVariantOverride('pop', 'glass');
    localStorage.setItem(VARIANT_OVERRIDE_KEY, JSON.stringify({ pop: 'glass' }));
    expect(activeVariant('pop')).toBe(DEFAULT_VARIANT.pop);
  });

  it('no event while sound is off', () => {
    setSoundEnabled(false);
    const listen = vi.fn();
    window.addEventListener(SOUND_EVENT, listen);
    playSound('celebrate');
    window.removeEventListener(SOUND_EVENT, listen);
    expect(listen).not.toHaveBeenCalled();
  });

  it('a celebration does not repeat within MIN_GAP_MS.celebrate', () => {
    const listen = vi.fn();
    window.addEventListener(SOUND_EVENT, listen);
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(300_000);
    playSound('celebrate');
    now.mockReturnValue(300_000 + MIN_GAP_MS.celebrate - 1);
    playSound('celebrate');
    window.removeEventListener(SOUND_EVENT, listen);
    expect(listen).toHaveBeenCalledTimes(1);
  });

  it('rapid presses do not stack up (one pop per MIN_GAP_MS)', () => {
    const now = vi.spyOn(performance, 'now');
    const listen = vi.fn();
    window.addEventListener(SOUND_EVENT, listen);
    // 20 presses in 100 ms.
    for (let i = 0; i < 20; i++) {
      now.mockReturnValue(100_000 + i * 5);
      playSound('pop');
    }
    window.removeEventListener(SOUND_EVENT, listen);
    expect(listen).toHaveBeenCalledTimes(Math.ceil(100 / MIN_GAP_MS.pop));
  });

  it('never more than MAX_VOICES at once', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const now = vi.spyOn(performance, 'now');
    const listen = vi.fn();
    window.addEventListener(SOUND_EVENT, listen);
    for (let i = 0; i < 10; i++) {
      now.mockReturnValue(200_000 + i * 1000);
      playSound('pop');
    }
    window.removeEventListener(SOUND_EVENT, listen);
    expect(listen).toHaveBeenCalledTimes(MAX_VOICES);
  });

  it('is silent in the back office', () => {
    window.history.replaceState(null, '', '/th/admin/orders');
    playSound('pop');
    expect(FakeAudioContext.created).toBe(0);
  });
});
