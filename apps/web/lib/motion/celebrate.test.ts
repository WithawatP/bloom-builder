import { beforeEach, describe, expect, it, vi } from 'vitest';
import { burstPetals } from './petals';
import { playSound } from '@/lib/sound/engine';
import { CELEBRATED_KEY, celebrate } from './celebrate';

vi.mock('./petals', () => ({ burstPetals: vi.fn() }));
vi.mock('@/lib/sound/engine', () => ({ playSound: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.mocked(burstPetals).mockClear();
  vi.mocked(playSound).mockClear();
});

describe('celebrate (M5.4)', () => {
  it('plays the celebration sound and bursts petals', () => {
    expect(celebrate('start')).toBe(true);
    expect(playSound).toHaveBeenCalledWith('celebrate');
    expect(burstPetals).toHaveBeenCalledTimes(1);
  });

  it('without `once`, every press celebrates (each "start arranging" is its own moment)', () => {
    celebrate('start');
    celebrate('start');
    expect(burstPetals).toHaveBeenCalledTimes(2);
  });

  it('`once` celebrates a key a single time, also after a reload (stored)', () => {
    expect(celebrate('paid', { once: 'paid:abc' })).toBe(true);
    expect(celebrate('paid', { once: 'paid:abc' })).toBe(false);
    expect(JSON.parse(localStorage.getItem(CELEBRATED_KEY)!)).toEqual(['paid:abc']);
    // Another order still celebrates.
    expect(celebrate('paid', { once: 'paid:def' })).toBe(true);
    expect(burstPetals).toHaveBeenCalledTimes(2);
    expect(playSound).toHaveBeenCalledTimes(2);
  });

  it('a key stored by an earlier page load is not celebrated again', () => {
    localStorage.setItem(CELEBRATED_KEY, JSON.stringify(['ordered:xyz']));
    expect(celebrate('ordered', { once: 'ordered:xyz' })).toBe(false);
    expect(burstPetals).not.toHaveBeenCalled();
  });

  it('remembers only the last 50 keys', () => {
    for (let i = 0; i < 60; i++) celebrate('paid', { once: `paid:${i}` });
    const stored = JSON.parse(localStorage.getItem(CELEBRATED_KEY)!) as string[];
    expect(stored).toHaveLength(50);
    expect(stored[0]).toBe('paid:10');
  });

  it('with storage blocked it still celebrates once on this page', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(celebrate('paid', { once: 'paid:blocked' })).toBe(true);
    expect(celebrate('paid', { once: 'paid:blocked' })).toBe(false);
    get.mockRestore();
    set.mockRestore();
  });
});
