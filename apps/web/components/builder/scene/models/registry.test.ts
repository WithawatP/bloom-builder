import { describe, expect, it } from 'vitest';
import { proceduralVariant, resolveFlowerModel } from './registry';

describe('flower model registry', () => {
  it('uses the procedural placeholder while no .glb exists', () => {
    expect(resolveFlowerModel({ modelKey: 'rose_red' })).toEqual({
      kind: 'procedural',
      variant: 'rose',
    });
  });

  it('loads /models/flower_<modelKey>.glb once the model is available', () => {
    expect(resolveFlowerModel({ modelKey: 'rose_red' }, new Set(['rose_red']))).toEqual({
      kind: 'gltf',
      url: '/models/flower_rose_red.glb',
    });
  });

  it('picks a placeholder shape from the model key', () => {
    expect(proceduralVariant('rose_pink')).toBe('rose');
    expect(proceduralVariant('tulip_white')).toBe('tulip');
    expect(proceduralVariant('peony')).toBe('peony');
    expect(proceduralVariant('daisy')).toBe('daisy');
    expect(proceduralVariant('lily')).toBe('lily');
    expect(proceduralVariant('hydrangea')).toBe('hydrangea');
    expect(proceduralVariant('orchid')).toBe('generic');
  });
});
